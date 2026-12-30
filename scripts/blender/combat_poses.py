"""Grounded melee poses, authored and baked in Blender; no runtime IK.

Targets are in the character's rest chest space. Two-bone IK keeps elbows
bent and wrists neutral. The melee socket correction puts the blade along
the grip instead of pointing back up the actor's hanging forearm.
"""
import math
from mathutils import Vector, Matrix

MELEE_ACTIONS = {'idle','ready','run','attack','heavy','finisher','ability1','ability2','ultimate','block','parry',
                 'light1','light2','light3','light4','light5'}

def smooth(x):
    x=max(0,min(1,x));return x*x*(3-2*x)

def keys(t, points):
    for i in range(1,len(points)):
        if t<=points[i][0]:
            a,v=points[i-1];b,w=points[i];f=smooth((t-a)/(b-a))
            return Vector(v).lerp(Vector(w),f)
    return Vector(points[-1][1])

def melee_pose(rig,style,anim,t,rot,lift):
    gun=anim.endswith('_gun')
    if gun:anim=anim[:-4];style='gun'
    if anim not in MELEE_ACTIONS:return False
    phase=t*math.tau
    def world(name):
        bone=rig.data.bones[name];basis=rig.pose.bones[name].matrix_basis
        return world(bone.parent.name) @ (bone.parent.matrix_local.inverted() @ bone.matrix_local) @ basis if bone.parent else bone.matrix_local @ basis
    def aim(name,target):
        bone=rig.data.bones[name];head=world(name).translation
        direction=Vector(target)-head
        if direction.length<.001:return
        q=(bone.tail_local-bone.head_local).rotation_difference(direction) @ bone.matrix_local.to_quaternion()
        parent=world(bone.parent.name).to_quaternion() if bone.parent else Matrix.Identity(4).to_quaternion()
        rest=(bone.parent.matrix_local.inverted() @ bone.matrix_local if bone.parent else bone.matrix_local).to_quaternion()
        rig.pose.bones[name].rotation_quaternion=rest.inverted() @ parent.inverted() @ q
    def limb(upper,lower,target,pole):
        shoulder=world(upper).translation;target=Vector(target)
        a=rig.data.bones[upper].length;b=rig.data.bones[lower].length
        axis=target-shoulder;distance=max(.03,min(axis.length,(a+b)*.985));axis.normalize()
        target=shoulder+axis*distance
        bend=Vector(pole)-shoulder;bend-=axis*bend.dot(axis)
        if bend.length<.001:bend=axis.cross(Vector((0,1,0)))
        bend.normalize();cos=max(-1,min(1,(a*a+distance*distance-b*b)/(2*a*distance)))
        elbow=shoulder+axis*(a*cos)+bend*(a*math.sqrt(1-cos*cos))
        aim(upper,elbow);aim(lower,target)
        return target
    def arm(side,at,pole):
        chest=world('chest') @ rig.data.bones['chest'].matrix_local.inverted()
        return limb('arm_'+side,'forearm_'+side,chest @ Vector(at),chest @ Vector(pole))
    # Stable stance with a quiet breathing cycle, never a rigid T-pose.
    rot('hips',0,0,-.055 if style=='rapier' else .025)
    rot('spine',.025);rot('head',-.025)
    lift('hips',-.024);rot('cape1',math.sin(phase)*.022);rot('cape2',math.sin(phase-.65)*.035)
    twohand=style in ['maul','staff','spear']
    armed=style not in ['unarmed','bow','gun']
    rest=(.14,-.36,1.19) if twohand else (.46,-.24,1.12) if armed else (.44,-.09,1.01)
    guard=(.14,-.43,1.28) if twohand else (.31,-.43,1.28) if armed else (.39,-.32,1.43)
    right=rest;left=(-.40,-.04,1.00);pole=(.65,.18,1.12)
    if anim=='idle':
        lift('chest',math.sin(phase)*.006);rot('head',-.025,0,math.sin(phase)*.012)
    elif anim=='ready':
        right=guard;left=(-.32,-.27,1.25);lift('chest',math.sin(phase)*.005)
    elif anim=='run':
        lift('hips',abs(math.sin(phase))*.028);rot('spine',.10);rot('chest',0,0,math.sin(phase)*.045)
        for side,s in [('L',-1),('R',1)]:
            v=math.sin(phase)*s;rot('thigh_'+side,v*.7);rot('shin_'+side,-max(0,-v)*.95);rot('foot_'+side,.18*v)
        right=(rest[0],rest[1]-.04,rest[2]+math.sin(phase)*.025)
        left=(-.40,-.08+math.sin(phase)*.14,1.05)
        rot('cape1',-.12+math.sin(phase)*.06);rot('cape2',-.18+math.sin(phase-.8)*.11)
    elif anim in ['block','parry']:
        right=(.22,-.43,1.48);left=(-.26,-.42,1.45);rot('spine',.07);lift('hips',-.055)
    else:
        idx=int(anim[-1]) if anim.startswith('light') else 1
        heavy=anim in ['heavy','finisher','ultimate'] or style=='maul' and idx in [3,5]
        thrust=not heavy and (style=='spear' or style=='rapier' and idx in [1,2,4] or idx==5 and style!='maul')
        if heavy:
            wind=(.34,.02,1.98);contact=(.32,-.57,1.29);follow=(.36,-.38,1.04);sign=1
        elif thrust:
            wind=(.41,-.20,1.35);contact=(.29,-.60,1.38);follow=(.30,-.55,1.32);sign=1
        elif idx==2:
            wind=(.05,-.36,1.43);contact=(.51,-.48,1.28);follow=(.63,-.20,1.13);sign=-1
        elif idx==3:
            wind=(.52,-.18,1.04);contact=(.26,-.54,1.43);follow=(.40,-.26,1.78);sign=1
        else:
            wind=(.60,.015 if idx==4 else -.13,1.55);contact=(.12,-.54,1.31);follow=(.04,-.31,1.12);sign=1
        # A readable gather, fast strike into the authoritative .38 contact,
        # decisive follow-through, then a deliberate return to guard.
        right=keys(t,[(0,guard),(.27,wind),(.38,contact),(.48,follow),(.66,follow),(.94,guard),(1,guard)])
        body=keys(t,[(0,(0,0,0)),(.27,(-.045,sign*.20,0)),(.38,(.09,-sign*.22,1)),(.48,(.14,-sign*.34,1)),(.66,(.08,-sign*.25,.5)),(1,(0,0,0))])
        rot('hips',0,0,body.y*.42);rot('spine',body.x*.45,0,body.y*.35);rot('chest',body.x*.5,0,body.y*.4)
        lift('hips',-.025-.035*body.z);rot('head',-body.x*.5,0,-body.y*.18)
        left=(-.38,-.10,1.18) if thrust else tuple(keys(t,[(0,(-.32,-.24,1.24)),(.27,(-.43,-.07,1.36)),(.48,(-.35,.04,1.15)),(1,(-.32,-.24,1.24))]))
        rot('cape1',.07*math.sin(t*math.pi)-.11*body.z);rot('cape2',-.12*math.sin(t*math.pi))
    if twohand:right=(min(.12,max(-.08,right[0])),max(-.43,right[1]),min(1.90,right[2]))
    arm('R',right,pole)
    if armed:rot('weapon',math.pi)
    if twohand:
        # The second hand actually reaches the rear of the same haft, rather
        # than being waved beside it. Fit the palm, not just its wrist pivot.
        # Central two-handed targets keep this grip inside both arms' reach.
        weapon=rig.data.bones['weapon']
        grip=world('weapon') @ (weapon.matrix_local.inverted() @ Vector((.52,-.07,.70)))
        palm=rig.data.bones['hand_L'].matrix_local.inverted() @ Vector((-.52,-.065,.86))
        left_wrist=grip.copy()
        chest=world('chest') @ rig.data.bones['chest'].matrix_local.inverted()
        for _ in range(8):
            limb('arm_L','forearm_L',left_wrist,chest @ Vector((-.60,.12,1.16)))
            left_wrist+=grip-world('hand_L') @ palm
    else:arm('L',left,(-.45,.28,1.13) if anim in ['idle','run'] else (-.8,.01,1.13))
    if anim!='run':
        # Plant both ankles while the hips coil and transfer weight. All root
        # travel remains the simulation's lunge, never hidden animation motion.
        for side,s in [('L',-1),('R',1)]:
            limb('thigh_'+side,'shin_'+side,(s*.18,-.12 if side=='L' else .10,.11),(s*.18,-1,.55))
            bone=rig.data.bones['foot_'+side];parent=world('shin_'+side).to_quaternion()
            restq=(bone.parent.matrix_local.inverted() @ bone.matrix_local).to_quaternion()
            rig.pose.bones[bone.name].rotation_quaternion=restq.inverted() @ parent.inverted() @ bone.matrix_local.to_quaternion()
    return True
