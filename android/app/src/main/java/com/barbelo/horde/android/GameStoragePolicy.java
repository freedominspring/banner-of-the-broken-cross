package com.barbelo.horde.android;
final class GameStoragePolicy {
    static boolean key(String key) {
        if(key==null||!key.startsWith("barbelo.")||key.length()>200)return false;
        for(int i=0;i<key.length();i++)if(key.charAt(i)<32)return false;
        return true;
    }
    static boolean value(String value){return value!=null&&value.length()<=16*1024*1024;}
}
