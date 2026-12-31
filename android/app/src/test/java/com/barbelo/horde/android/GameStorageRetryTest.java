package com.barbelo.horde.android;

import android.content.SharedPreferences;
import java.lang.reflect.Proxy;
import java.util.HashMap;
import java.util.Map;
import org.junit.Test;
import static org.junit.Assert.*;

/** A failed commit can still update the in-process preference map. */
public class GameStorageRetryTest {
    private final Map<String,Object> memory = new HashMap<>(), disk = new HashMap<>();
    private int attempts;
    private SharedPreferences.Editor edit() {
        Map<String,Object> pending = new HashMap<>();
        return (SharedPreferences.Editor)Proxy.newProxyInstance(getClass().getClassLoader(),
            new Class<?>[]{SharedPreferences.Editor.class}, (self,method,args) -> {
                if(method.getName().equals("commit")){
                    memory.putAll(pending);
                    if(++attempts==1)return false;
                    disk.putAll(memory);
                    return true;
                }
                if(method.getName().startsWith("put")){pending.put((String)args[0],args[1]);return self;}
                throw new AssertionError(method.getName());
            });
    }
    private GameStorage storage() {
        memory.put("initialized",true); memory.put("v:barbelo.profile","old");
        return new GameStorage((SharedPreferences)Proxy.newProxyInstance(getClass().getClassLoader(),
            new Class<?>[]{SharedPreferences.class}, (self,method,args) -> {
                if(method.getName().equals("edit"))return edit();
                if(method.getName().startsWith("get"))return memory.getOrDefault(args[0],args[1]);
                throw new AssertionError(method.getName());
            }));
    }
    @Test public void identicalRetryMustReachDisk() {
        GameStorage s=storage();
        assertFalse(s.write("barbelo.profile","pending"));
        assertFalse(disk.containsKey("v:barbelo.profile"));
        assertTrue(s.write("barbelo.profile","pending"));
        assertEquals(2,attempts);
        assertEquals("pending",disk.get("v:barbelo.profile"));
        assertEquals(1L,disk.get("retry"));
    }
    @Test public void unrelatedWriteDoesNotResurrectFailedChanges() {
        GameStorage s=storage();
        assertFalse(s.write("barbelo.profile","pending"));
        assertTrue(s.write("barbelo.options","changed"));
        assertEquals("old",disk.get("v:barbelo.profile"));
        assertEquals("changed",disk.get("v:barbelo.options"));
    }
}
