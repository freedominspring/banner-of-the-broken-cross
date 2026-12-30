package com.barbelo.horde.android;

import android.view.KeyEvent;

/** Canonical W3C Gamepad layout, matching the existing PC InputMapper. */
public final class ControllerMapping {
    private ControllerMapping() {}
    public static int button(int key) {
        switch (key) {
            case KeyEvent.KEYCODE_BUTTON_A: return 0;
            case KeyEvent.KEYCODE_BUTTON_B: return 1;
            case KeyEvent.KEYCODE_BUTTON_X: return 2;
            case KeyEvent.KEYCODE_BUTTON_Y: return 3;
            case KeyEvent.KEYCODE_BUTTON_L1: return 4;
            case KeyEvent.KEYCODE_BUTTON_R1: return 5;
            case KeyEvent.KEYCODE_BUTTON_L2: return 6;
            case KeyEvent.KEYCODE_BUTTON_R2: return 7;
            case KeyEvent.KEYCODE_BUTTON_SELECT: return 8;
            case KeyEvent.KEYCODE_BUTTON_START: return 9;
            case KeyEvent.KEYCODE_BUTTON_THUMBL: return 10;
            case KeyEvent.KEYCODE_BUTTON_THUMBR: return 11;
            case KeyEvent.KEYCODE_DPAD_UP: return 12;
            case KeyEvent.KEYCODE_DPAD_DOWN: return 13;
            case KeyEvent.KEYCODE_DPAD_LEFT: return 14;
            case KeyEvent.KEYCODE_DPAD_RIGHT: return 15;
            case KeyEvent.KEYCODE_BUTTON_MODE: return 16;
            default: return -1;
        }
    }
    public static float axis(float value, float flat) {
        if (!Float.isFinite(value) || Math.abs(value) <= Math.max(0, flat)) return 0;
        return Math.max(-1, Math.min(1, value));
    }
    public static float trigger(float value, float minimum, float maximum) {
        if (!Float.isFinite(value) || !Float.isFinite(minimum) || !Float.isFinite(maximum) || maximum <= minimum) return 0;
        return Math.max(0, Math.min(1, (value - minimum) / (maximum - minimum)));
    }
}
