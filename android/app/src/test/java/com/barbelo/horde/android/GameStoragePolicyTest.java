package com.barbelo.horde.android;
import org.junit.Test;
import static org.junit.Assert.*;
public class GameStoragePolicyTest {
    @Test public void gameKeysOnly(){assertFalse(GameStoragePolicy.key(null));assertFalse(GameStoragePolicy.key("other"));assertTrue(GameStoragePolicy.key("barbelo.profile"));assertTrue(GameStoragePolicy.key("barbelo.profile.slot-1.bak"));}
    @Test public void keyBounds(){String key="barbelo.";while(key.length()<200)key+="x";assertTrue(GameStoragePolicy.key(key));assertFalse(GameStoragePolicy.key(key+"x"));for(int i=0;i<32;i++)assertFalse(GameStoragePolicy.key("barbelo."+(char)i));}
    @Test public void values(){assertFalse(GameStoragePolicy.value(null));assertTrue(GameStoragePolicy.value(""));assertTrue(GameStoragePolicy.value("saved-profile"));assertFalse(GameStoragePolicy.value(new String(new char[16*1024*1024+1])));}
}
