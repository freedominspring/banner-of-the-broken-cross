package com.barbelo.horde.android;
import android.content.SharedPreferences;
import org.json.JSONObject;
import java.util.Iterator;
import java.util.Map;
/** App-private, package/signing-stable storage. Never clears legacy WebView data.
 * Editor.commit synchronously acknowledges the backing-store write. */
final class GameStorage {
    private final SharedPreferences preferences;
    private boolean failed;
    // SharedPreferences mutates its process cache even on a failed disk write.
    // Restore the uncommitted key in the next transaction and force disk I/O
    // even on an identical retry. Failed migrations/clears remain fail-closed.
    private String dirtyKey, oldValue;
    GameStorage(SharedPreferences preferences){this.preferences=preferences;}
    private boolean commit(SharedPreferences.Editor editor){
        if(failed)return false;
        try {if(editor.commit())return true;}catch(Exception ignored){}
        failed=true;return false;
    }
    synchronized String snapshot(){
        if(failed||dirtyKey!=null)return "{}";
        try {
            JSONObject values=new JSONObject();
            for(Map.Entry<String,?> entry:preferences.getAll().entrySet())
                if(entry.getKey().startsWith("v:")) {
                    if(!(entry.getValue() instanceof String))return "{}";
                    String key=entry.getKey().substring(2);
                    if(!GameStoragePolicy.key(key)||!GameStoragePolicy.value((String)entry.getValue()))return "{}";
                    values.put(key,entry.getValue());
                }
            return new JSONObject().put("initialized",preferences.getBoolean("initialized",false)).put("values",values).toString();
        }catch(Exception ignored){return "{}";}
    }
    synchronized boolean initialize(String legacy){
        if(failed)return false;
        if(preferences.getBoolean("initialized",false))return true; // Occupied native profiles always win.
        for(String key:preferences.getAll().keySet())if(key.startsWith("v:"))return false; // Corrupt marker must not overwrite occupied saves.
        if(!GameStoragePolicy.value(legacy))return false;
        try {
            JSONObject data=new JSONObject(legacy);
            // Validate the complete migration BEFORE writing any field.
            Iterator<String> names=data.keys();
            while(names.hasNext()){String key=names.next();Object value=data.get(key);if(!GameStoragePolicy.key(key)||!(value instanceof String)||!GameStoragePolicy.value((String)value))return false;}
            SharedPreferences.Editor editor=preferences.edit();names=data.keys();
            while(names.hasNext()){String key=names.next();editor.putString("v:"+key,data.getString(key));}
            return commit(editor.putBoolean("initialized",true));
        }catch(Exception ignored){return false;}
    }
    synchronized boolean write(String key,String value){
        if(failed||!preferences.getBoolean("initialized",false)||!GameStoragePolicy.key(key)||!GameStoragePolicy.value(value))return false;
        String name="v:"+key;
        String previous=name.equals(dirtyKey)?oldValue:preferences.getString(name,null);
        if(dirtyKey==null && value.equals(previous))return true;
        SharedPreferences.Editor editor=preferences.edit();
        if(dirtyKey!=null) {
            editor.putString(dirtyKey,oldValue);
            editor.putLong("retry",preferences.getLong("retry",0L)+1);
        }
        try {
            if(editor.putString(name,value).commit()){dirtyKey=null;oldValue=null;return true;}
        }catch(Exception uncertain){failed=true;return false;}
        dirtyKey=name;oldValue=previous;
        return false;
    }
    synchronized boolean remove(String key){
        if(failed||dirtyKey!=null||!preferences.getBoolean("initialized",false)||!GameStoragePolicy.key(key))return false;
        if(!preferences.contains("v:"+key))return true;
        return commit(preferences.edit().remove("v:"+key));
    }
    synchronized boolean clear(){if(failed||dirtyKey!=null)return false;return commit(preferences.edit().clear().putBoolean("initialized",true));}
}
