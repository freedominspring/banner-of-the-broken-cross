package com.barbelo.horde.android;
import org.junit.Test;
import static org.junit.Assert.*;
import android.view.KeyEvent;
public class ControllerMappingTest {
    @Test public void standardButtons(){assertEquals(0,ControllerMapping.button(KeyEvent.KEYCODE_BUTTON_A));assertEquals(1,ControllerMapping.button(KeyEvent.KEYCODE_BUTTON_B));assertEquals(2,ControllerMapping.button(KeyEvent.KEYCODE_BUTTON_X));assertEquals(3,ControllerMapping.button(KeyEvent.KEYCODE_BUTTON_Y));assertEquals(9,ControllerMapping.button(KeyEvent.KEYCODE_BUTTON_START));assertEquals(12,ControllerMapping.button(KeyEvent.KEYCODE_DPAD_UP));assertEquals(15,ControllerMapping.button(KeyEvent.KEYCODE_DPAD_RIGHT));assertEquals(-1,ControllerMapping.button(KeyEvent.KEYCODE_ESCAPE));}
    @Test public void axisClampsAndRejectsInvalid(){assertEquals(0,ControllerMapping.axis(Float.NaN,0),0);assertEquals(0,ControllerMapping.axis(.05f,.1f),0);assertEquals(1,ControllerMapping.axis(2,0),0);assertEquals(-1,ControllerMapping.axis(-2,0),0);}
    @Test public void analogTriggerNormalization(){assertEquals(0,ControllerMapping.trigger(-1,-1,1),0);assertEquals(.5f,ControllerMapping.trigger(0,-1,1),0);assertEquals(1,ControllerMapping.trigger(1,-1,1),0);assertEquals(0,ControllerMapping.trigger(Float.NaN,0,1),0);assertEquals(0,ControllerMapping.trigger(1,1,1),0);}
}
