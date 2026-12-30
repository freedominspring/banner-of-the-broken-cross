"""Original rigged character library. Run with Blender 4.5 LTS --background --python.

Editable .blend and compact native GPU payloads sampled from Blender armatures.
The legacy builder is retained for animation authoring. rebuild_retro.py replaces
its geometry with tailored meshes using a licensed CC0 anatomical base.
"""
import bpy, math, json, re, struct, sys
from pathlib import Path
from mathutils import Vector, Matrix, Euler
sys.path.insert(0,str(Path(__file__).resolve().parent))
from combat_poses import melee_pose

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'assets' / 'models'
ART = ROOT / 'art' / 'characters'
OUT.mkdir(parents=True, exist_ok=True)
ART.mkdir(parents=True, exist_ok=True)
ANIMATIONS_ONLY = '--animations-only' in sys.argv
ADD_MISSION_TWO = '--add-mission-two' in sys.argv
if __name__ == '__main__' and not ANIMATIONS_ONLY and not ADD_MISSION_TWO:
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
bpy.context.scene.render.fps = 60
bpy.context.preferences.filepaths.save_version = 0 # Git is the incremental art history.
C = Matrix(((1,0,0,0),(0,0,1,0),(0,-1,0,0),(0,0,0,1)))
CI = C.inverted()
manifest = {'format':1, 'generator':'Blender 4.5 LTS / original Banner character library', 'characters':{}, 'attachments':{}, 'clips':{}}
source = (ROOT / 'src/engine/render/sprites.ts').read_text(encoding='utf8')
looks = {}
for ident, body in re.findall(r'^  (\w+): \{ (body:.*?) \},?$', source, re.M):
    values = {}
    for key, text, number in re.findall(r'(\w+): (?:\x27([^\x27]*)\x27|([\d.]+))', body):
        values[key] = text if text else float(number)
    looks[ident] = values
looks['orc_brute'] = dict(looks['orc_grunt'], weapon='maul', scale=1.35)
for mask in ['hare','bull','owl','wolf','ram','serpent','raven','boar']:
    looks['masked_eight_'+mask] = dict(looks['masked_eight'], mask=mask)
looks['leviathan'] = {'kind':'serpent','body':'#264c50','accent':'#a3a780','skin':'#264c50','weapon':'none','scale':1}
looks['salome'] = dict(looks['tavern_seamstress'],body='#634866',accent='#c2a573',hair='#30221b')
looks['nicanor'] = dict(looks['english_lord'],body='#344b48',accent='#a89a64',hair='#a79d89',weapon='none')
looks['copyist'] = dict(looks['councilor'],body='#7b6a4e',accent='#c4b897',weapon='none')
MISSION_TWO_LOOKS = {
 'ash_witch':dict(looks['magisterium_priest'],body='#332e43',accent='#b77a42',skin='#bda48c',hair='#dad0b7',weapon='staff',kind='robe'),
 'thorn_bound':dict(looks['gray_hound'],body='#253529',accent='#98774b',skin='#394834',kind='hound',weapon='none'),
 'crowned_child':dict(looks['basement_youth'],body='#d7c9aa',accent='#ba9b4a',hair='#3c2820',scale=.65,weapon='none'),
 'sparrow':dict(looks['gray_hound'],body='#795a38',accent='#c7b38c',skin='#3b3026',kind='bird',weapon='none'),
 'modern_parent':dict(looks['tavern_seamstress'],body='#536b83',accent='#d6c3a6',weapon='none'),
 'modern_child':dict(looks['basement_youth'],body='#c85f38',accent='#dfbd64',scale=.65,weapon='none'),
 'modern_shopper':dict(looks['merchant'],body='#607259',accent='#d6c8ad',weapon='none'),
 'modern_driver':dict(looks['tavern_drunk'],body='#414f66',accent='#b1a284',weapon='none'),
 'cafe_server':dict(looks['basement_friend'],body='#714a3a',accent='#d5ccb1',weapon='none'),
 'cafe_barista':dict(looks['basement_machinist'],body='#34584b',accent='#c6af87',weapon='none'),
 'roofer':dict(looks['tomas'],body='#6c6657',accent='#b38b54',weapon='none'),
 'baker':dict(looks['merchant'],body='#c2ad88',accent='#77533a',weapon='none'),
 'onion_seller':dict(looks['tavern_seamstress'],body='#66754b',accent='#c0a76a',weapon='none'),
 'medieval_child':dict(looks['basement_youth'],body='#997843',accent='#c1b08a',scale=.65,weapon='none'),
 'medieval_mother':dict(looks['tavern_seamstress'],body='#896c72',accent='#b4a789',weapon='none'),
 'widow':dict(looks['basement_elder'],body='#746344',accent='#c5b491',weapon='none'),
 'refugee_worker':dict(looks['tomas'],body='#606452',accent='#a3916b',weapon='none'),
 'refugee_vendor':dict(looks['merchant'],body='#5c645e',accent='#b39b61',weapon='none'),
 'gate_soldier':dict(looks['tavern_watchman'],body='#41596a',accent='#a29263',weapon='sword'),
 'gate_medic':dict(looks['disciple_john'],body='#b0aa86',accent='#5a6b59',weapon='none'),
 'injured_scout':dict(looks['tavern_watchman'],body='#59624c',accent='#9c8158',weapon='none'),
 'mourner':dict(looks['disciple_mary'],body='#5c5660',accent='#998d7d',weapon='none'),
}
looks.update(MISSION_TWO_LOOKS)

def rgb(hex):
    if len(hex)==4: hex='#'+''.join(c*2 for c in hex[1:])
    return tuple(int(hex[i:i+2],16)/255 for i in (1,3,5))

def material(name, color, rough=.7, metal=0, glow=0, cloth=False):
    mat = bpy.data.materials.get(name)
    if mat: return mat
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*rgb(color), 1)
    mat.use_nodes = True
    p = mat.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = (*[c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4 for c in rgb(color)],1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    p.inputs['Emission Color'].default_value = mat.diffuse_color
    p.inputs['Emission Strength'].default_value = glow
    mat['roughness'], mat['metal'], mat['glow'], mat['cloth'] = rough, metal, glow, cloth
    return mat

def rig_bones(kind):
    if kind == 'bird':
        return [('root',None,(0,0,0),(0,0,.1)),('body','root',(0,0,.12),(0,-.12,.2)),('head','body',(0,-.12,.22),(0,-.21,.24)),('wing_L','body',(-.08,0,.15),(-.3,.03,.14)),('wing_R','body',(.08,0,.15),(.3,.03,.14)),('tail','body',(0,.08,.13),(0,.25,.12))]
    if kind == 'instrument':
        return [('root',None,(0,0,0),(0,0,.1))] + [('ring'+str(i),'root',(0,0,.25),(0,0,.35)) for i in range(3)]
    if kind == 'serpent':
        return [('root',None,(0,0,0),(0,-1,0))] + [('coil'+str(i),'root' if i == 0 else 'coil'+str(i-1),(0,i*3,0),(0,i*3+3,0)) for i in range(23)] + [('jaw','coil0',(0,-2,-1),(0,-6,-1))]
    if kind == 'hound':
        bones = [('root',None,(0,0,0),(0,0,.2)),('hips','root',(0,.5,.85),(0,.25,.85)),('chest','hips',(0,-.35,.95),(0,-.7,1)),('neck','chest',(0,-.68,1.05),(0,-.95,1.1)),('head','neck',(0,-1,1.15),(0,-1.4,1.1)),('jaw','head',(0,-1.1,.99),(0,-1.5,.96)),('tail','hips',(0,.65,.96),(0,1.35,.75))]
        for side, x in [('L',-.24),('R',.24)]:
            for prefix, y, parent in [('front',-.45,'chest'),('back',.52,'hips')]:
                bones += [(prefix+'_'+side,parent,(x,y,.88),(x,y+.07,.44)),(prefix+'shin_'+side,prefix+'_'+side,(x,y+.07,.44),(x,y-.06,.09)),(prefix+'paw_'+side,prefix+'shin_'+side,(x,y-.06,.09),(x,y-.25,.07))]
        return bones
    bones = [('root',None,(0,0,0),(0,0,.2)),('hips','root',(0,0,.96),(0,0,1.12)),('spine','hips',(0,0,1.12),(0,0,1.36)),('chest','spine',(0,0,1.36),(0,0,1.59)),('neck','chest',(0,0,1.59),(0,0,1.72)),('head','neck',(0,0,1.72),(0,0,2)),('jaw','head',(0,-.07,1.79),(0,-.15,1.72)),('cape1','chest',(0,.14,1.51),(0,.2,1.02)),('cape2','cape1',(0,.2,1.02),(0,.25,.48))]
    for side, s in [('L',-1),('R',1)]:
        bones += [('arm_'+side,'chest',(s*.29,0,1.52),(s*.47,0,1.19)),('forearm_'+side,'arm_'+side,(s*.47,0,1.19),(s*.52,-.055,.91)),('hand_'+side,'forearm_'+side,(s*.52,-.055,.91),(s*.52,-.07,.79)),('thigh_'+side,'hips',(s*.145,0,.96),(s*.17,-.025,.53)),('shin_'+side,'thigh_'+side,(s*.17,-.025,.53),(s*.17,0,.11)),('foot_'+side,'shin_'+side,(s*.17,0,.11),(s*.17,-.19,.07))]
    bones += [('weapon','hand_R',(.52,-.07,.84),(.52,-.07,1.08))]
    return bones

def armature(ident, kind):
    data = bpy.data.armatures.new(ident+' Skeleton')
    obj = bpy.data.objects.new(ident+' Rig',data)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    for name,parent,head,tail in rig_bones(kind):
        b = data.edit_bones.new(name); b.head=head; b.tail=tail
        if parent: b.parent=data.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT'); obj.select_set(False)
    return obj

class Figure:
    def __init__(self, ident, look, kind):
        self.id,self.look,self.kind = ident,look,kind
        self.rig = armature(ident,kind)
        self.objects=[]
        self.cloth=material(ident+' woven cloth',look['body'],cloth=True)
        self.trim=material(ident+' dyed trim',look['accent'],.48,cloth=True)
        self.skin=material(ident+' skin',look['skin'],.76)
        self.hair=material(ident+' hair',look.get('hair','#211b18'),.82)
        self.iron=material('Blackened forged iron','#424b56',.32,.8)
        self.steel=material('Honed steel edges','#b3bbc0',.23,.92)
        self.gold=material('Worn brass','#b29a59',.35,.75)
        self.leather=material('Weathered leather','#30231b',.8)
        self.dark=material('Eye sockets','#16151a',.84)
        self.ivory=material('Ivory','#dad2b2',.54)
    def bind(self,obj,mat,bone,weights=None):
        bpy.context.view_layer.objects.active=obj
        bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
        obj.data.materials.append(mat)
        obj.name=self.id+' '+obj.name
        if weights:
            groups={n:obj.vertex_groups.new(name=n) for n in self.rig.data.bones.keys()}
            for v in obj.data.vertices:
                for n,w in weights(obj.matrix_world@v.co).items():
                    if w > .0001: groups[n].add([v.index],w,'REPLACE')
        else:
            obj.vertex_groups.new(name=bone).add(list(range(len(obj.data.vertices))),1,'REPLACE')
        mod=obj.modifiers.new('Armature deform','ARMATURE'); mod.object=self.rig
        obj.parent=self.rig
        for p in obj.data.polygons: p.use_smooth=True
        self.objects.append(obj)
        return obj
    def oval(self,name,at,size,mat,bone='head',segments=16,rings=10):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=segments,ring_count=rings,location=at)
        obj=bpy.context.object; obj.name=name; obj.scale=size
        return self.bind(obj,mat,bone)
    def box(self,name,at,size,mat,bone='hips',bevel=.025):
        bpy.ops.mesh.primitive_cube_add(size=1,location=at)
        obj=bpy.context.object; obj.name=name; obj.scale=size
        bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
        if bevel:
            mod=obj.modifiers.new('Soft forged edges','BEVEL');mod.width=bevel;mod.segments=2
            bpy.context.view_layer.objects.active=obj;bpy.ops.object.modifier_apply(modifier=mod.name)
            mod=obj.modifiers.new('Weighted corner normals','WEIGHTED_NORMAL')
            bpy.ops.object.modifier_apply(modifier=mod.name)
        return self.bind(obj,mat,bone)
    def tube(self,name,points,radii,mat,bone='head',sides=10,weights=None):
        verts=[];faces=[]
        for i,point in enumerate(points):
            p=Vector(point);prev=Vector(points[max(0,i-1)]);nex=Vector(points[min(len(points)-1,i+1)])
            tangent=(nex-prev).normalized();right=tangent.cross(Vector((0,1,0)))
            if right.length < .01:right=tangent.cross(Vector((1,0,0)))
            right.normalize();up=right.cross(tangent).normalized()
            for j in range(sides):
                a=j*math.tau/sides;r=radii[i] if isinstance(radii,list) else radii
                verts.append(p+(right*math.cos(a)+up*math.sin(a))*r)
        for i in range(len(points)-1):
            for j in range(sides):
                a=i*sides+j;b=i*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
        faces += [tuple(reversed(range(sides))),tuple(range((len(points)-1)*sides,len(points)*sides))]
        mesh=bpy.data.meshes.new(name);mesh.from_pydata(verts,[],faces);mesh.update()
        obj=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(obj)
        return self.bind(obj,mat,bone,weights)
    def garment(self, robe=False, broad=1):
        rings=[(.91,.24,.15),(1.08,.24,.16),(1.25,.29,.17),(1.46,.31,.17),(1.55,.27,.14)]
        if robe:rings=[(.18,.36,.22),(.45,.33,.21),(.72,.29,.18)]+rings
        verts=[];faces=[];sides=20
        for z,rx,ry in rings:
            for i in range(sides):
                a=i*math.tau/sides;verts.append((math.cos(a)*rx*broad,math.sin(a)*ry*(1+.035*math.cos(a*6)),z))
        for j in range(len(rings)-1):
            for i in range(sides):
                a=j*sides+i;b=j*sides+(i+1)%sides;faces.append((a,b,b+sides,a+sides))
        faces.append(tuple(range((len(rings)-1)*sides,len(rings)*sides)))
        mesh=bpy.data.meshes.new('Tailored silhouette');mesh.from_pydata(verts,[],faces);mesh.update()
        obj=bpy.data.objects.new('Tailored tunic',mesh);bpy.context.collection.objects.link(obj)
        def weights(p):
            if p.z<1.02:return {'hips':1}
            k=min(1,max(0,(p.z-1.02)/.5));return {'hips':1-k,'chest':k}
        self.bind(obj,self.cloth,'chest',weights)
        # Front embroidery, closures and a separate leather waist belt.
        self.box('Leather belt',(0,-.005,1.015),(.51*broad,.34,.065),self.leather)
        self.box('Brass buckle',(0,-.188,1.015),(.09,.025,.08),self.gold)
        self.box('Buckle inset',(0,-.205,1.015),(.052,.008,.045),self.dark)
        for i in range(5): self.oval('Tunic fastening',(0,-.176,1.17+i*.067),(.013,.012,.013),self.gold,'chest',8,5)
        self.tube('Collar piping',[(-.14,-.1,1.55),(0,-.17,1.46),(.14,-.1,1.55)],.016,self.trim,'chest')
    def face(self,orc=False,mask=None,female=False,beard=False):
        width=.18 if female else .195 if not orc else .235
        self.oval('Sculpted head',(0,-.005,1.815),(width,.167,.24),self.skin)
        self.oval('Jaw planes',(0,-.035,1.73),(width*.8,.143,.095),self.skin)
        self.tube('Nose bridge',[(0,-.151,1.88),(0,-.205,1.81),(0,-.185,1.795)],[.026,.036,.027],self.skin)
        self.tube('Mouth line',[(-.053,-.161,1.737),(0,-.177,1.73),(.053,-.161,1.737)],.006,self.dark)
        for s in [-1,1]:
            self.oval('Ear',(s*width*.98,0,1.83),(.036,.025,.064),self.skin)
            self.oval('Upper cheek',(s*.098,-.119,1.786),(.069,.047,.062),self.skin)
            self.oval('Eye socket',(s*.073,-.147,1.855),(.043,.024,.025),self.dark)
            self.oval('Eye whites',(s*.073,-.164,1.855),(.029,.012,.014),self.ivory,segments=12,rings=6)
            eye=material(self.id+' irises','#2f7040' if self.id=='natalie' else '#61452b',.35)
            if orc:eye=material('Orc amber irises','#cfa44a',.4,.1,.12)
            self.oval('Iris',(s*.072,-.175,1.855),(.012,.006,.013),eye,segments=10,rings=6)
            self.oval('Pupil',(s*.072,-.181,1.855),(.005,.003,.009),self.dark,segments=8,rings=5)
            self.tube('Brow',[(s*.025,-.164,1.885),(s*.071,-.167,1.897),(s*.115,-.147,1.883)],.012,self.hair)
            if orc:
                self.tube('Tusks',[(s*.105,-.13,1.72),(s*.12,-.183,1.755),(s*.11,-.18,1.8)],[.029,.02,.001],self.ivory)
        if not orc:
            self.oval('Hair crown',(0,.025,1.973),(width*1.035,.177,.115),self.hair)
            for s in [-1,1]:
                self.tube('Swept fringe',[(s*.12,.035,2.02),(s*.12,-.11,1.985),(s*.14,-.14,1.91)],[.065,.047,.014],self.hair)
                if female or self.id in ['bard','teacher','king_charles','basement_elder']:
                    self.tube('Layered hair',[(s*.16,.045,1.96),(s*.19,.105,1.76),(s*.13,.16,1.55)],[.08,.065,.025],self.hair)
            if female:
                self.tube('Braided hair',[(.13,.12,1.82),(.18,.16,1.64),(.16,.15,1.43)],[.05,.04,.015],self.hair,'chest')
                for i in range(6):self.oval('Braid weave',(.16+.012*math.sin(i*2),.15,1.48+i*.04),(.041,.036,.032),self.hair,'chest',10,6)
        if beard:
            for s in [-1,0,1]:self.tube('Beard locks',[(s*.09,-.12,1.76),(s*.075,-.15,1.68),(s*.04,-.105,1.6)],[.057,.045,.004],self.hair)
        if mask:
            self.oval('Carved mask',(0,-.144,1.83),(.197,.068,.23),self.gold)
            for s in [-1,1]:
                self.oval('Mask eye opening',(s*.078,-.207,1.855),(.038,.015,.022),self.dark)
                if mask=='hare':self.tube('Long hare ear',[(s*.1,-.12,2),(s*.16,-.08,2.28),(s*.13,-.08,2.45)],[.055,.04,.005],self.ivory)
                elif mask in ['bull','ram']:self.tube('Curved horn',[(s*.15,-.06,1.99),(s*.34,0,2.08),(s*.35,-.08,2.28),(s*.21,-.14,2.24)],[.065,.052,.032,.003],self.ivory)
                elif mask in ['wolf','boar']:
                    self.oval('Animal muzzle',(0,-.225,1.77),(.12,.13,.068),self.gold)
                    self.tube('Animal tusk',[(s*.1,-.24,1.73),(s*.13,-.3,1.82)],[.035,.001],self.ivory)
                elif mask=='owl':self.oval('Owl brow disc',(s*.088,-.19,1.88),(.092,.045,.1),self.ivory)
                elif mask=='raven':self.tube('Raven beak',[(0,-.19,1.82),(0,-.37,1.77)],[.08,.002],self.iron)
                elif mask=='serpent':self.tube('Cobra crest',[(s*.17,-.04,1.79),(s*.25,-.05,1.98),(s*.12,-.07,2.14)],[.055,.08,.002],self.gold)
    def cape(self, full=False):
        verts=[];faces=[];rows=9;cols=9
        for j in range(rows):
            f=j/(rows-1);z=1.52-f*(1.08 if full else .64)
            for i in range(cols):
                q=i/(cols-1)*2-1
                verts.append((q*(.29+f*.13),.195+f*.08+math.cos(q*math.pi*4)*.018,z))
        for j in range(rows-1):
            for i in range(cols-1):
                a=j*cols+i;faces.append((a,a+1,a+1+cols,a+cols))
        me=bpy.data.meshes.new('Weighted cloth panels');me.from_pydata(verts,[],faces);me.update()
        obj=bpy.data.objects.new('Travel cloak',me);bpy.context.collection.objects.link(obj)
        def weights(p):
            k=min(1,max(0,(1.4-p.z)/.65));return {'cape1':1-k,'cape2':k}
        self.bind(obj,self.trim,'cape1',weights)
        for s in [-1,1]:self.oval('Cloak brooch',(s*.23,-.11,1.53),(.029,.018,.029),self.gold,'chest',10,6)
    def limbs(self, armored=False,broad=1):
        for side,s in [('L',-1),('R',1)]:
            shoulder=(s*.29,0,1.52);elbow=(s*.47,0,1.19);wrist=(s*.52,-.055,.91)
            self.tube('Upper sleeve',[shoulder,elbow],[.105*broad,.078],self.cloth,'arm_'+side)
            self.oval('Elbow seam',elbow,(.079,.08,.09),self.leather,'forearm_'+side,12,7)
            self.tube('Forearm sleeve',[elbow,wrist],[.077,.06],self.cloth,'forearm_'+side)
            self.tube('Bracer',[(s*.493,-.025,1.1),(s*.515,-.05,.94)],[.083,.068],self.iron if armored else self.leather,'forearm_'+side)
            self.oval('Palm',(s*.52,-.065,.86),(.061,.035,.074),self.skin,'hand_'+side,12,7)
            for f in range(4):
                x=s*.52+(f-1.5)*.022
                self.tube('Finger',[(x,-.07,.83),(x,-.09,.78),(x,-.11,.8)],[.011,.01,.006],self.skin,'hand_'+side,6)
            self.tube('Thumb',[(s*.48,-.075,.88),(s*.46,-.095,.83)],[.018,.009],self.skin,'hand_'+side,7)
            hip=(s*.145,0,.96);knee=(s*.17,-.025,.53);ankle=(s*.17,0,.11)
            self.tube('Trousers thigh',[hip,knee],[.135*broad,.095],self.cloth,'thigh_'+side)
            self.tube('Lower trousers',[knee,ankle],[.093,.064],self.cloth,'shin_'+side)
            self.tube('Tall leather boot',[(s*.17,-.005,.4),ankle],[.101,.08],self.leather,'shin_'+side)
            self.box('Boot toe',(s*.17,-.08,.08),(.18,.32,.14),self.leather,'foot_'+side,.035)
            self.box('Boot sole',(s*.17,-.08,.025),(.19,.33,.045),self.dark,'foot_'+side,.01)
            for z in [.23,.34]:self.box('Boot buckle',(s*.17,-.103,z),(.061,.017,.031),self.gold,'shin_'+side,.007)
            if armored:
                self.oval('Layered shoulder plate',(s*.32,.005,1.51),(.17*broad,.17,.12),self.iron,'arm_'+side)
                self.box('Knee plate',(s*.17,-.11,.53),(.13,.045,.14),self.iron,'shin_'+side)
                for a in [-1,1]:self.oval('Armor rivet',(s*.32+a*.08,-.14,1.5),(.015,.012,.015),self.gold,'arm_'+side,8,5)
    def weapon(self,kind):
        bone='weapon';x=.52;y=-.07;z=.84
        if kind=='none':return
        if kind in ['sword','flame','rapier','short','knives','hook']:
            length=.93 if kind!='short' and kind!='knives' else .56
            width=.035 if kind=='rapier' else .065
            self.box('Leather wrapped hilt',(x,y,z),(.044,.043,.18),self.leather,bone,.008)
            self.box('Swept cross guard',(x,y,z+.1),(.27,.053,.045),self.gold,bone,.013)
            self.oval('Pommel',(x,y,z-.11),(.036,.035,.04),self.gold,bone,12,7)
            # Diamond blade cross section, not a rectangular paddle.
            verts=[(x-width,y,z+.12),(x,y-.025,z+.12),(x+width,y,z+.12),(x,y+.025,z+.12),(x-width*.7,y,z+length),(x,y-.018,z+length),(x+width*.7,y,z+length),(x,y+.018,z+length),(x,y,z+length+.18)]
            faces=[(i,(i+1)%4,(i+1)%4+4,i+4) for i in range(4)]+[(i+4,(i+1)%4+4,8) for i in range(4)]
            me=bpy.data.meshes.new('Diamond ground blade');me.from_pydata(verts,[],faces);me.update();obj=bpy.data.objects.new('Signature blade',me);bpy.context.collection.objects.link(obj);self.bind(obj,self.steel,bone)
            if kind=='flame':
                glow=material('Isaiah etched flame','#fdb765',.28,.4,.65)
                self.tube('Luminous blade fuller',[(x,y-.027,z+.2),(x,y-.02,z+length)],[.009,.004],glow,bone,6)
            if kind=='hook':self.tube('Hook tip',[(x,y,z+length),(x+.12,y,z+length+.1),(x+.2,y,z+length-.08)],[.04,.03,.001],self.steel,bone)
            if kind=='knives':self.box('Offhand knife',(-.52,-.07,1.04),(.038,.028,.4),self.steel,'hand_L',.01)
        elif kind in ['maul','staff','spear','chain','beads','oil']:
            length=1.7 if kind in ['staff','spear'] else .85
            self.tube('Carved haft',[(x,y,z-.4),(x,y,z+length-.4)],.026,self.leather,bone)
            if kind=='maul':
                self.box('Maul head',(x,y,z+.42),(.42,.23,.23),self.iron,bone,.035)
                for s in [-1,1]:self.box('Maul polished face',(x+s*.21,y,z+.42),(.035,.23,.23),self.steel,bone,.012)
            elif kind=='spear':self.tube('Leaf spearhead',[(x,y,z+1.3),(x,y,z+1.55)],[.08,.002],self.steel,bone)
            elif kind=='staff':
                self.oval('Crystal staff cage',(x,y,z+1.3),(.1,.1,.12),self.gold,bone)
                self.oval('Staff crystal',(x,y,z+1.36),(.067,.067,.15),material('Staff blue crystal','#7ecadd',.24,.35,.5),bone)
            elif kind=='oil':self.oval('Sealed oil vessel',(x,y,z+.15),(.11,.1,.15),self.iron,bone)
            else:
                for i in range(12):self.oval('Prayer chain bead',(x+.08*math.sin(i*.7),y,z-i*.035),(.024,.024,.027),self.gold,bone,8,5)
        elif kind=='bow':
            self.tube('Recurved bow',[(x,y,z-.65),(x+.11,y,z-.4),(x+.13,y,z),(x+.11,y,z+.4),(x,y,z+.65)],[.018,.026,.032,.026,.018],self.leather,bone)
            self.tube('Bow string',[(x,y,z-.65),(x-.07,y,z),(x,y,z+.65)],.004,self.ivory,bone,5)
            self.box('Quiver',(0,.24,1.27),(.17,.13,.58),self.leather,'chest')
            for i in range(5):self.tube('Quiver arrow',[(i*.028-.05,.24,1.35),(i*.028-.05,.24,1.8)],.006,self.gold,'chest',5)
        elif kind=='shield':
            self.weapon('sword')
            self.oval('Shield rim',(-.52,-.08,1.02),(.29,.07,.4),self.iron,'hand_L')
            self.oval('Shield face',(-.52,-.14,1.02),(.263,.038,.37),self.trim,'hand_L')
            self.oval('Shield boss',(-.52,-.188,1.02),(.075,.05,.075),self.steel,'hand_L')
        elif kind in ['pistol','smg','rifle','shotgun','lmg','energy']:
            length=.35 if kind=='pistol' else .65 if kind=='smg' else .95
            self.box('Pistol grip',(x,y+.065,z-.04),(.07,.14,.16),self.leather,bone,.016)
            self.box('Forged receiver',(x,y,z-.16),(.11,.12,.25),self.iron,bone,.018)
            self.tube('Gun barrel',[(x,y,z-.28),(x,y,z-length)],[.039,.033],self.steel,bone,12)
            self.tube('Muzzle bore',[(x,y,z-length-.005),(x,y,z-length-.023)],.024,self.dark,bone,10)
            self.box('Front sight',(x,y-.065,z-length+.05),(.025,.055,.022),self.iron,bone,.004)
            if kind!='pistol':
                self.box('Wooden shoulder stock',(x,y,z+.17),(.09,.16,.32),self.leather,bone,.02)
                self.box('Hand guard',(x,y,z-.4),(.12,.135,.2),self.leather,bone,.015)
                self.box('Detachable magazine',(x,y+.12,z-.17),(.08,.2,.12),self.iron,bone,.008)
            if kind=='lmg':self.box('Box magazine',(x+.1,y+.08,z-.2),(.2,.15,.2),self.iron,bone,.016)
            if kind=='energy':
                for i in range(5):self.box('Energized coil',(x,y,z-.3-i*.09),(.15,.15,.03),material('Arc weapon coils','#69bdd7',.3,.5,.6),bone,.008)

def humanoid(f):
    id,L=f.id,f.look;orc=L['kind']=='orc';robe=L['kind']=='robe' or id in ['teacher','egyptian_queen','arabian_king','magisterium_priest']
    female=id in ['natalie','amara','aseel','egyptian_queen','tavern_seamstress','disciple_mary','basement_elder','salome','ash_witch','modern_parent','medieval_mother','onion_seller','widow','mourner']
    armor=orc or id in ['wayward','aseel','stone','dominion_guard','masked_eight'] or id.startswith('masked_eight_')
    broad=1.22 if orc or id=='edmund' else .94 if female else 1
    f.garment(robe,broad);f.limbs(armor,broad)
    mask=L.get('mask','wolf' if L['kind'] in ['masked','boss'] else None)
    f.face(orc,mask,female,id in ['bard','teacher','king_charles','basement_elder','disciple_peter','disciple_andrew','edmund'])
    if not orc and id not in ['christian','edmund','tomas','basement_machinist','basement_youth','dream_crowd_1','tavern_drunk']:
        f.cape(L['kind'] in ['robe','masked','boss'] or id in ['wayward','bard','teacher'])
    if armor:
        # Shaped, layered armor with engraved edges instead of smooth toy plates.
        f.tube('Forged breastplate',[(0,-.04,1.15),(0,-.05,1.34),(0,-.025,1.53)],[.22*broad,.29*broad,.23*broad],f.iron,'chest',12)
        for z,width in [(1.19,.22),(1.28,.27),(1.47,.245)]:
            f.tube('Breastplate etched edge',[(-width,-.14,z),(0,-.34,z-.025),(width,-.14,z)],.008,f.gold,'chest',6)
        for s in [-1,1]:
            f.box('Articulated tasset',(s*.14,-.17,1.03),(.24,.04,.16),f.iron,'hips',.018)
            for j in range(3):f.box('Layered pauldron lame',(s*(.31+j*.015),-.01,1.55-j*.045),(.3-j*.025,.29,.065),f.iron,'arm_L' if s<0 else 'arm_R',.025)
    else:
        # Layered hems, seams and asymmetric travel pouches retain identity at game distance.
        for s in [-1,1]:
            f.tube('Stitched front seam',[(s*.19,-.16,1.14),(s*.21,-.16,1.33),(s*.18,-.15,1.48)],.006,f.trim,'chest',5)
        f.box('Belt satchel',(.25,.05,1.02),(.14,.18,.2),f.leather,'hips',.025)
        f.box('Satchel flap',(.25,-.045,1.075),(.14,.025,.1),f.leather,'hips',.012)
    if L['kind'] in ['robe','masked','boss']:
        f.tube('Deep hood arch',[(-.2,.02,1.75),(-.21,.03,2.02),(0,.04,2.13),(.21,.03,2.02),(.2,.02,1.75)],[.065,.09,.1,.09,.065],f.cloth)
    if id in ['wayward','king_charles','arabian_king','egyptian_queen']:
        points=[(math.cos(i*math.tau/24)*.202,math.sin(i*math.tau/24)*.171,1.98) for i in range(25)]
        f.tube('Royal circlet',points,.018,f.gold)
        for i in [-1,0,1]:f.tube('Circlet points',[(i*.09,-.157,1.98),(i*.09,-.157,2.065)],[.02,.001],f.gold)
    if id=='edmund':
        f.box('Mechanic apron',(0,-.185,1.01),(.36,.028,.49),f.leather)
        for i in [-1,1]:f.box('Apron tool loop',(i*.12,-.21,1.04),(.035,.023,.16),f.gold)
    if id in ['christian','teacher','magisterium_priest']:
        f.box('Cross pendant stem',(0,-.193,1.39),(.018,.018,.1),f.gold,'chest',.005)
        f.box('Cross pendant arms',(0,-.195,1.41),(.065,.019,.018),f.gold,'chest',.005)
    if id in ['natalie','bard','councilor']:
        f.box('Bound book at belt',(-.25,-.04,1.01),(.13,.22,.24),f.trim)
        f.box('Book page block',(-.25,-.055,1.01),(.135,.19,.19),f.ivory)
    if id=='arabian_king':
        for i in range(4):f.oval('Indigo turban wrap',(0,.01,1.99+i*.028),(.22-i*.013,.19-i*.008,.055),f.trim)
    if id in ['natalie','basement_elder','tavern_seamstress','disciple_mary']:
        f.tube('Head scarf', [(-.16,.02,1.94),(0,.035,2.06),(.16,.02,1.94)],[.055,.065,.055],f.trim)
    if id=='basement_machinist':
        for s in [-1,1]:f.tube('Brass spectacles',[(s*.073+math.cos(i*math.tau/16)*.045,-.179,1.855+math.sin(i*math.tau/16)*.031) for i in range(17)],.005,f.gold)
    if id=='bard':
        f.oval('Lute bowl',(-.29,.25,1.2),(.17,.11,.25),f.leather,'chest')
        f.box('Lute neck',(-.29,.25,1.6),(.06,.045,.37),f.leather,'chest',.01)
    # Adult, grounded adventure-game proportions: compact skulls and facial
    # features, not oversized mascot heads. Transform head-bound geometry only;
    # skeleton pivots, body proportions and weapon sockets remain shared.
    for obj in f.objects:
        if not any(g.name in ['head','jaw'] for g in obj.vertex_groups): continue
        inv=obj.matrix_world.inverted()
        for v in obj.data.vertices:
            p=obj.matrix_world@v.co;p.x*=.79;p.y*=.9;p.z=1.64+(p.z-1.64)*.72
            v.co=inv@p
        obj.data.update()
    f.weapon(L['weapon'])

def hound(f):
    f.oval('Hound flank',(0,.25,.87),(.3,.65,.29),f.cloth,'hips',20,12)
    f.oval('Hound chest',(0,-.34,.97),(.34,.4,.35),f.cloth,'chest',20,12)
    f.oval('Wolf neck',(0,-.73,1.1),(.22,.3,.25),f.cloth,'neck')
    f.oval('Wolf skull',(0,-1.05,1.2),(.22,.27,.2),f.cloth,'head')
    f.oval('Wolf muzzle',(0,-1.31,1.12),(.14,.25,.09),f.cloth,'head')
    f.oval('Black nose',(0,-1.52,1.15),(.11,.07,.065),f.dark,'head')
    f.oval('Lower jaw',(0,-1.27,1.01),(.13,.23,.055),f.cloth,'jaw')
    for side,s in [('L',-1),('R',1)]:
        f.tube('Wolf ear',[(s*.14,-.97,1.32),(s*.21,-.94,1.62)],[.085,.003],f.cloth,'head')
        f.oval('Hound eye',(s*.174,-1.19,1.24),(.029,.025,.026),material('Hound red eyes','#db7052',.35,.1,.45),'head',10,6)
        for prefix,y in [('front',-.45),('back',.52)]:
            f.tube('Muscular leg',[(s*.24,y,.88),(s*.24,y+.07,.44)],[.1,.07],f.cloth,prefix+'_'+side)
            f.tube('Hock',[(s*.24,y+.07,.44),(s*.24,y-.06,.09)],[.065,.04],f.cloth,prefix+'shin_'+side)
            f.oval('Paw',(s*.24,y-.13,.08),(.085,.15,.07),f.cloth,prefix+'paw_'+side)
        for j in range(5):f.tube('Wolf tooth',[(s*.1,-1.45+j*.06,1.08),(s*.1,-1.45+j*.06,1.015)],[.018,.001],f.ivory,'head',6)
    f.tube('Wolf tail',[(0,.65,.96),(0,1.05,.85),(0,1.35,.62)],[.12,.09,.02],f.cloth,'tail')
    for i in range(5):
        y=-.3+i*.2
        f.oval('Back mouth',(0,y,1.17),(.1,.12,.027),f.dark,'chest' if i<2 else 'hips',12,6)
        for s in [-1,1]:f.tube('Back mouth tooth',[(s*.06,y,1.18),(s*.025,y,1.23)],[.018,.001],f.ivory,'chest' if i<2 else 'hips',6)

def instrument(f):
    f.oval('Crimson glass resonator',(0,0,.19),(.14,.14,.17),material('Lothen crimson glass','#b43343',.2,.3,.1),'root',24,16)
    for z,r in [(.04,.14),(.3,.09),(.36,.07)]:
        f.tube('Engraved brass collar',[(math.cos(i*math.tau/32)*r,math.sin(i*math.tau/32)*r,z) for i in range(33)],.014,f.gold,'root',8)
    f.tube('Lothen throat',[(0,0,.3),(0,0,.42)],[.055,.055],f.gold,'root',16)
    f.box('Lothen dark cap',(0,0,.43),(.1,.1,.055),f.iron,'root',.01)
    for k in range(3):
        radius=.17+k*.035
        f.tube('Floating filigree ring',[(math.cos(i*math.tau/32)*radius,math.sin(i*math.tau/32)*radius,.25) for i in range(33)],.007,f.gold,'ring'+str(k),6)
    for i in range(8):
        a=i*math.tau/8;f.tube('Inlaid rune',[(math.cos(a)*.143,math.sin(a)*.143,.13),(math.cos(a)*.143,math.sin(a)*.143,.25)],.004,material('Lothen golden inlay','#edcf86',.3,.6,.3),'root',6)

def serpent(f):
    points=[(0,i*3,0) for i in range(24)]
    radii=[3.8*(1-i/25)**.85+.14 for i in range(24)]
    def weights(p):
        t=min(22,max(0,p.y/3));a=int(t);b=min(22,a+1);k=t-a
        return {'coil'+str(a):1-k,'coil'+str(b):k} if a!=b else {'coil'+str(a):1}
    f.tube('Serpent armored body',points,radii,f.cloth,'root',20,weights)
    f.oval('Leviathan cranium',(0,-2,1),(3.9,5,3.2),f.cloth,'coil0',24,16)
    f.oval('Leviathan lower jaw',(0,-4,-1.8),(3.2,4.2,.8),f.cloth,'jaw',20,12)
    f.oval('Immense mouth',(0,-6,0),(2.8,.4,1.5),f.dark,'coil0',20,12)
    for s in [-1,1]:
        f.oval('Amber sea-monster eye',(s*3,-4.3,2),(0.6,.5,.4),material('Leviathan amber','#dda843',.22,.3,.7),'coil0')
        f.oval('Slit pupil',(s*3.02,-4.68,2),(.1,.06,.36),f.dark,'coil0')
        f.tube('Sea-monster horns',[(s*2,0,3),(s*3.2,1,5),(s*4,3,6)],[.65,.4,.001],f.ivory,'coil0')
        for j in range(7):
            x=s*(.4+j*.35);f.tube('Serpent fangs',[(x,-6.2,1),(x,-6.6,-.5)],[.18,.002],f.ivory,'coil0',8)
            f.tube('Lower serpent fangs',[(x,-6,-1.8),(x,-6.4,-.7)],[.14,.002],f.ivory,'jaw',8)
    for i in range(1,22):
        r=radii[i];bone='coil'+str(i)
        f.tube('Dorsal armored spine',[(0,i*3,r*.9),(0,i*3+1,r+2.4*(1-i/25))],[r*.3,.001],f.trim,bone)
        for s in [-1,1]:f.tube('Flank scale ridge',[(s*r*.75,i*3-.7,r*.5),(s*r*.87,i*3,r*.5),(s*r*.75,i*3+.7,r*.5)],[.12,.16,.12],f.trim,bone,6)

def pose(rig,kind,style,anim,t):
    for p in rig.pose.bones:p.rotation_mode='QUATERNION';p.rotation_quaternion=(1,0,0,0);p.location=(0,0,0);p.scale=(1,1,1)
    def rot(n,x=0,y=0,z=0):
        if n not in rig.pose.bones:return
        b=rig.data.bones[n];q=b.matrix_local.to_quaternion()
        rig.pose.bones[n].rotation_quaternion=q.inverted()@Euler((x,y,z),'XYZ').to_quaternion()@q
    def lift(n,z):
        q=rig.data.bones[n].matrix_local.to_quaternion();rig.pose.bones[n].location=q.inverted()@Vector((0,0,z))
    phase=t*math.tau
    if kind=='instrument':
        for i in range(3):rot('ring'+str(i),math.sin(phase)*.35,math.cos(phase+i)*.35,phase*(1 if i%2 else -1))
        return
    if kind=='bird':
        rot('head',0,math.sin(phase)*.13,math.sin(phase*.5)*.25)
        if anim in ['run','swim','reach']:rot('wing_L',0,math.sin(phase)*.9,0);rot('wing_R',0,-math.sin(phase)*.9,0)
        elif anim=='interact':rot('head',.4*max(0,math.sin(phase)))
        rot('tail',0,math.sin(phase)*.08,0)
        return
    if kind=='serpent':
        for i in range(23):rot('coil'+str(i),math.sin(phase-i*.43)*.06,0,math.sin(phase-i*.36)*.16)
        rot('jaw',math.sin(phase)*.12+.14);return
    if kind=='hound':
        if anim in ['run','swim']:
            lift('hips',abs(math.sin(phase))*.055)
            for side,s in [('L',-1),('R',1)]:
                for prefix,shift in [('front',0),('back',math.pi)]:
                    v=math.sin(phase+shift+(0 if s==1 else math.pi));rot(prefix+'_'+side,v*.65);rot(prefix+'shin_'+side,-max(0,v)*.7)
            rot('tail',0,0,math.sin(phase)*.22)
        elif anim in ['death','downed']:rot('root',0,t*1.5 if anim=='death' else 1.5,0);lift('hips',-.4*t if anim=='death' else -.4)
        elif anim in ['attack','light1','heavy','finisher','ranged']:
            gather=min(1,t/.27);strike=min(1,max(0,(t-.27)/.11));recover=min(1,max(0,(t-.48)/.52));a=strike*(1-recover*recover*(3-2*recover))
            lift('hips',-.06*gather*(1-strike));rot('chest',.14*gather*(1-strike)-.35*a);rot('head',-.48*a);rot('jaw',.65*min(1,t/.27)*(1-recover));rot('tail',0,0,-.12*a)
        elif anim in ['hit','knockback']:rot('chest',.4*math.exp(-t*5));rot('head',.25*math.exp(-t*5))
        else:rot('head',0,0,math.sin(phase)*.035);rot('tail',0,0,math.sin(phase)*.1)
        return
    if melee_pose(rig,style,anim,t,rot,lift):return
    # Deliberately held anticipation -> strike at 38% -> follow-through -> recovery.
    # Runtime remaps the clip's contact interval to authoritative active frames.
    rot('arm_R',-.18);rot('forearm_R',-.25);rot('arm_L',.05)
    rot('cape1',math.sin(phase)*.045);rot('cape2',math.sin(phase-.7)*.075)
    if anim=='idle':
        lift('chest',math.sin(phase)*.009);rot('chest',0,0,math.sin(phase)*.012);rot('head',0,math.sin(phase)*.025)
    elif anim=='run':
        lift('hips',abs(math.sin(phase))*.035);rot('spine',.11);rot('chest',0,0,math.sin(phase)*.075)
        for side,s in [('L',-1),('R',1)]:
            v=math.sin(phase)*s;rot('thigh_'+side,v*.7);rot('shin_'+side,-max(0,-v)*.95);rot('foot_'+side,.18*v)
            rot('arm_'+side,-v*.48-.15);rot('forearm_'+side,-.45-max(0,v)*.25)
        rot('cape1',-.13+math.sin(phase)*.08);rot('cape2',-.22+math.sin(phase-.8)*.14)
    elif anim in ['light1','light2','light3','light4','light5','attack','heavy','finisher','ability1','ability2','ultimate']:
        heavy=anim in ['heavy','finisher'];idx=int(anim[-1]) if anim.startswith('light') else 1
        wind=min(1,t/.26);swing=min(1,max(0,(t-.26)/.22));recover=min(1,max(0,(t-.48)/.52));ease=recover*recover*(3-2*recover)
        sign=1 if idx%2 else -1;anticipation=wind*(1-swing);follow=swing*(1-ease)
        rot('hips',0,0,sign*(.16*anticipation-.16*follow));rot('spine',.1*follow,0,sign*(.3*anticipation-.4*follow));rot('chest',.18*follow,0,sign*(.3*anticipation-.45*follow))
        rot('thigh_L',-.22*follow);rot('shin_L',-.22*follow);rot('thigh_R',.14*follow)
        if heavy or (style=='maul' and idx%2) or idx==3:
            rot('arm_R',-2.4*anticipation+.7*follow,0,-.22);rot('forearm_R',-.8*anticipation-.2*follow)
            rot('arm_L',-1.7*anticipation+.2*follow,0,.25);rot('forearm_L',-.65)
        elif style in ['rapier','spear'] or idx==5:
            rot('arm_R',-1.05*wind*(1-ease),0,-.22);rot('forearm_R',-1.2*anticipation+.25*follow);rot('arm_L',.4*follow,0,.2)
        else:
            rot('arm_R',-.8*wind*(1-ease),sign*.55*anticipation,sign*(-1.2*anticipation+.9*follow));rot('forearm_R',-.85*anticipation-.18*follow);rot('arm_L',.25*follow,0,.22)
        if idx==4:
            rot('chest',.2*follow,0,.65*anticipation-1.0*follow);rot('arm_R',-.45*wind*(1-ease),-.55*anticipation,1.1*anticipation-1.2*follow)
        rot('weapon',-.35*follow);rot('cape1',.15*anticipation-.2*follow);rot('cape2',-.2*math.sin(t*math.pi))
    elif anim in ['shoot','reload']:
        rot('arm_R',-1.35+.09*math.sin(t*math.pi));rot('forearm_R',-.2)
        rot('arm_L',-.95,0,.3);rot('forearm_L',-1.1)
        if anim=='reload':rot('forearm_L',-.55-.6*math.sin(t*math.pi));rot('hand_L',0,.4*math.sin(t*math.pi),0);rot('arm_R',-1.1)
    elif anim in ['cast','ranged','aim','charge','font']:
        a=1 if anim in ['aim','charge','font'] else math.sin(t*math.pi)
        if style=='bow' and anim in ['ranged','aim']:
            rot('arm_R',-1.4,0,-.3);rot('forearm_R',-1.3*(1-t*.7));rot('arm_L',-1.35,0,.55);rot('forearm_L',-.18)
        else:
            rot('arm_L',-1.5*a,0,.35*a);rot('forearm_L',-.5*a);rot('hand_L',-.45*a)
            rot('arm_R',-.7*a,0,-.3*a);rot('forearm_R',-.7*a);rot('chest',-.08*a)
    elif anim in ['block','parry']:
        a=1 if anim=='block' else math.sin(t*math.pi)
        rot('arm_R',-.95,0,-.45);rot('forearm_R',-1.05);rot('arm_L',-1,0,.3);rot('forearm_L',-1.2);rot('spine',.08*a)
        rot('thigh_L',-.18);rot('shin_L',-.25)
    elif anim in ['hit','knockback']:
        a=math.exp(-t*5);rot('spine',-.38*a);rot('chest',-.22*a);rot('head',-.22*a);rot('arm_L',-.45*a,0,.4*a);rot('arm_R',-.25,0,-.4*a)
        if style not in ['unarmed','bow']:rot('weapon',math.pi)
    elif anim in ['death','downed']:
        a=t*t*(3-2*t) if anim=='death' else 1
        rot('root',0,-1.5*a,0);lift('hips',-.78*a);rot('thigh_L',.25*a);rot('thigh_R',-.2*a);rot('arm_L',-.3*a,0,.4*a);rot('head',-.25*a)
    elif anim=='dodge':
        a=math.sin(t*math.pi);rot('root',-t*math.tau,0,0);lift('hips',-.45*a);rot('thigh_L',-1.2*a);rot('shin_L',-1.4*a);rot('thigh_R',-.9*a);rot('shin_R',-1.4*a);rot('spine',.45*a)
    elif anim in ['swim','reach']:
        rot('root',math.pi/2);lift('hips',-.91)
        for side,s in [('L',-1),('R',1)]:
            rot('arm_'+side,-1.6 if anim=='reach' else phase+(math.pi if s==1 else 0),0,s*.4);rot('forearm_'+side,-.2);rot('thigh_'+side,math.sin(phase*2)*s*.18);rot('shin_'+side,-.1)
        rot('head',-.35)
    elif anim in ['pour','offer','knead','measure','ladle','write','injured','sit','mourn','direct','roll','cough','apple','gate_lift']:
        a=math.sin(t*math.pi); pulse=math.sin(phase)
        if anim=='pour':rot('arm_R',-.8,0,-.15);rot('forearm_R',-.9);rot('hand_R',0,pulse*.32,-.4*a);rot('arm_L',-.55);rot('forearm_L',-.6)
        elif anim=='offer':rot('arm_R',-.9*a);rot('forearm_R',-.3-.7*a);rot('hand_R',.1,0,-.1);rot('chest',-.06*a)
        elif anim=='knead':rot('chest',.12);rot('arm_R',-.75+pulse*.08);rot('arm_L',-.75-pulse*.08);rot('forearm_R',-.55);rot('forearm_L',-.55);lift('hips',-.015*(1+pulse))
        elif anim=='measure':rot('arm_R',-1.1,0,-.25);rot('arm_L',-.85,0,.25);rot('forearm_R',-.3-pulse*.1);rot('head',.15)
        elif anim=='ladle':rot('arm_R',-.6-.3*pulse,0,.1);rot('forearm_R',-.6-.2*pulse);rot('hand_R',0,.2*pulse,0);rot('arm_L',-.7);rot('forearm_L',-.5)
        elif anim=='write':rot('head',.2);rot('arm_R',-.65);rot('forearm_R',-.9);rot('hand_R',.06*pulse,0,.08*pulse)
        elif anim=='injured':rot('chest',.15,0,.08);rot('arm_R',-.3);rot('forearm_R',-1.3);rot('thigh_L',pulse*.18);rot('thigh_R',-pulse*.12)
        elif anim=='sit':lift('hips',-.5);rot('thigh_L',-1.3);rot('thigh_R',-1.3);rot('shin_L',1.35);rot('shin_R',1.35);rot('head',.08)
        elif anim=='mourn':rot('head',.25);rot('chest',.08);rot('arm_R',-.6*a);rot('forearm_R',-.4-.6*a)
        elif anim=='direct':rot('arm_R',-1.25*a,0,-.45*a);rot('forearm_R',-.15);rot('chest',0,0,.12*a);rot('head',0,0,.15*a)
        elif anim=='roll':rot('root',t*math.tau,0,0);lift('hips',-.35*math.sin(t*math.pi));rot('thigh_L',-.8*a);rot('thigh_R',-.8*a);rot('arm_L',-1.2*a);rot('arm_R',-1.2*a)
        elif anim=='cough':rot('chest',.18+.08*pulse);rot('head',.15);rot('arm_R',-.8);rot('forearm_R',-1.4)
        elif anim=='apple':rot('arm_L',-.7);rot('forearm_L',-.7);rot('arm_R',-.65);rot('forearm_R',-.8);rot('hand_R',0,0,.25*pulse)
        elif anim=='gate_lift':rot('arm_L',-1.35*a);rot('arm_R',-1.35*a);rot('forearm_L',-.35);rot('forearm_R',-.35);lift('hips',-.12*(1-a))
    elif anim in ['talk','interact','repair']:
        rot('head',math.sin(phase)*.035,0,math.sin(phase*.5)*.04);rot('jaw',math.sin(phase*3)**2*.08)
        rot('arm_L',-.5-.15*math.sin(phase),0,.2);rot('forearm_L',-.7+.12*math.sin(phase));rot('hand_L',0,0,math.sin(phase)*.12)

CLIPS = {'idle':(2.4,True),'run':(.72,True),'light1':(.65,False),'light2':(.65,False),'light3':(.7,False),'light4':(.74,False),'light5':(.85,False),'attack':(.8,False),'heavy':(1.05,False),'cast':(.8,False),'ranged':(.8,False),'aim':(1.8,True),'charge':(1.8,True),'font':(1.8,True),'block':(1.6,True),'parry':(.32,False),'hit':(.32,False),'knockback':(.55,False),'death':(1.1,False),'downed':(1.8,True),'dodge':(.55,False),'finisher':(.6,False),'ability1':(.8,False),'ability2':(.9,False),'ultimate':(1.2,False),'swim':(1.5,True),'reach':(1.2,True),'talk':(2.6,True),'interact':(1.2,True),'repair':(1.2,True)}
CLIPS.update({'shoot':(.24,False),'reload':(1.4,False)})
CLIPS['ready']=(2.4,True)
CLIPS.update({'idle_gun':(2.4,True),'ready_gun':(2.4,True),'run_gun':(.72,True)})
STORY_CLIPS={'pour':(2.2,True),'offer':(2.4,True),'knead':(2.0,True),'measure':(2.6,True),'ladle':(2.4,True),'write':(2.0,True),'injured':(1.2,True),'sit':(3.0,True),'mourn':(3.0,True),'direct':(2.2,True),'roll':(1.4,False),'cough':(2.0,True),'apple':(2.6,True),'gate_lift':(2.4,False)}
CLIPS.update(STORY_CLIPS)
ONLY_CLIPS=next((set(arg.split('=',1)[1].split(',')) for arg in sys.argv if arg.startswith('--clips=')),None)
if ONLY_CLIPS and not ONLY_CLIPS.issubset(CLIPS):raise ValueError('Unknown animation in --clips')
cached_clips={}

def make_clips(f,style):
    key=f.kind+'-'+style
    if key in cached_clips:
        f.rig.animation_data_create();f.rig.animation_data.action=bpy.data.actions.get(key+' / idle') or cached_clips[key][0]
        return key
    file='clips-'+key+'.json'
    library=json.loads((OUT/file).read_text(encoding='utf8')) if ONLY_CLIPS else {'bones':list(f.rig.data.bones.keys()),'clips':{}}
    actions=[]
    for name,(duration,loop) in CLIPS.items():
        if ONLY_CLIPS and name not in ONLY_CLIPS:continue
        frames=max(3,round(duration*60)+1);samples=[]
        f.rig.animation_data_create();f.rig.animation_data.action=None
        action=bpy.data.actions.new(key+' / '+name);action.use_fake_user=True
        f.rig.animation_data.action=action
        for frame in range(frames):
            bpy.context.scene.frame_set(frame+1)
            t=frame/(frames-1);pose(f.rig,f.kind,style,name,t)
            for p in f.rig.pose.bones:
                p.keyframe_insert('location',frame=frame+1,group=p.name)
                p.keyframe_insert('rotation_quaternion',frame=frame+1,group=p.name)
            bpy.context.view_layer.update()
            for p in f.rig.pose.bones:
                local=p.parent.matrix.inverted()@p.matrix if p.parent else p.matrix
                local=C@local@CI;loc,q,scale=local.decompose()
                samples.extend(round(v,6) for v in [*loc,q.x,q.y,q.z,q.w,*scale])
        library['clips'][name]={'duration':duration,'loop':loop,'frames':frames,'samples':samples}
        actions.append(action)
    (OUT/file).write_text(json.dumps(library,separators=(',',':')),encoding='utf8')
    print('BAKED',key,len(actions),'actions',flush=True)
    manifest['clips'][key]=file;cached_clips[key]=actions
    f.rig.animation_data.action=bpy.data.actions.get(key+' / idle') or actions[0]
    return key

def export_mesh(f,style,height):
    pose(f.rig,f.kind,style,'idle',0);bpy.context.view_layer.update()
    bones=list(f.rig.data.bones);index={b.name:i for i,b in enumerate(bones)}
    textured=bool(getattr(f,'textured',False));stride=56 if textured else 48
    meta={'id':f.id,'rig':f.kind,'bones':[],'height':height,'clips':f.kind+'-'+style,'vertexStride':stride}
    if textured:meta['artRevision']='grounded-retro-1'
    for b in bones:
        m=C@b.matrix_local@CI;loc,q,sc=(C@(b.parent.matrix_local.inverted()@b.matrix_local if b.parent else b.matrix_local)@CI).decompose()
        inv=m.inverted()
        meta['bones'].append({'name':b.name,'parent':index[b.parent.name] if b.parent else -1,'inverseBind':[inv[r][c] for c in range(4) for r in range(4)],'rest':[*loc,q.x,q.y,q.z,q.w,*sc]})
    data=bytearray();count=0;minimum=[1e10]*3;maximum=[-1e10]*3
    for obj in f.objects:
        me=obj.data;me.calc_loop_triangles();mat=me.materials[0]
        color=[round(max(0,min(1,c))*255) for c in mat.diffuse_color[:3]]+[255 if mat.get('cloth') else 128]
        # Weighted anatomy/clothes carry the rig's complete group list. An
        # empty weapon group is not equipment and must not hide the body in
        # unarmed Campaign scenes or disable its earned-cloth skin channel.
        weapon_group=obj.vertex_groups.get('weapon')
        weighted_weapon=weapon_group and any(g.group==weapon_group.index and g.weight>.0001 for v in me.vertices for g in v.groups)
        if weighted_weapon or any(n in obj.name for n in ['Offhand knife','Shield']): color[3]=64
        normalmat=obj.matrix_world.to_3x3().inverted().transposed()
        for tri in me.loop_triangles:
            for li in tri.loops:
                v=me.vertices[me.loops[li].vertex_index]
                p=C@(obj.matrix_world@v.co);n=(C.to_3x3()@(normalmat@me.corner_normals[li].vector)).normalized()
                weights=sorted([(index[obj.vertex_groups[g.group].name],g.weight) for g in v.groups if obj.vertex_groups[g.group].name in index],key=lambda v:-v[1])[:4]
                total=sum(w for _,w in weights) or 1
                joints=[i for i,_ in weights]+[0]*(4-len(weights));values=[round(w/total*255) for _,w in weights]+[0]*(4-len(weights));values[0]+=255-sum(values)
                vertex_color=color[:]
                if me.color_attributes.active_color:
                    ca=me.color_attributes.active_color
                    cc=ca.data[li if ca.domain=='CORNER' else v.index].color_srgb
                    vertex_color[:3]=[round(max(0,min(1,c))*255) for c in cc[:3]]
                data.extend(struct.pack('<6f12B3f',*p,*n,*vertex_color,*joints,*values,mat.get('roughness',.7),mat.get('metal',0),mat.get('glow',0)))
                if textured:
                    uv=me.uv_layers.active.data[li].uv if me.uv_layers.active else (-1,-1)
                    data.extend(struct.pack('<2f',*uv))
                for k in range(3):minimum[k]=min(minimum[k],p[k]);maximum[k]=max(maximum[k],p[k])
                count+=1
    meta['bounds']=[minimum,maximum];meta['vertices']=count
    js=json.dumps(meta,separators=(',',':')).encode();js+=b' '*((-len(js))%4)
    (OUT/(f.id+'.b3d')).write_bytes(struct.pack('<4I',0x31443342,2 if textured else 1,len(js),count)+js+data)
    manifest['characters'][f.id]={'mesh':f.id+'.b3d','clips':meta['clips'],'height':height,'rig':f.kind,'weapon':f.look.get('weapon','none'),'vertices':count}
    print('MODEL',f.id,count,'vertices',flush=True)

if __name__ == '__main__' and ANIMATIONS_ONLY:
    # Preserve the existing sculpted meshes, weights, identities, collection
    # layout and any custom-named actions. Re-bake generated actions in place.
    from types import SimpleNamespace
    bpy.ops.wm.open_mainfile(filepath=str(ART/'banner-character-library.blend'))
    bpy.context.preferences.filepaths.save_version=0
    bpy.context.scene.render.fps=60
    manifest=json.loads((OUT/'manifest.json').read_text(encoding='utf8'))
    for action in list(bpy.data.actions):
        parts=action.name.split(' / ')
        if len(parts)==2 and parts[0] in manifest['clips'] and parts[1] in (ONLY_CLIPS or CLIPS):
            bpy.data.actions.remove(action,do_unlink=True)
    for rig in bpy.data.objects:
        key=rig.get('runtime_clips') if rig.type=='ARMATURE' else None
        if not key:continue
        kind,style=key.split('-',1)
        hidden=[(c,c.hide_viewport) for c in rig.users_collection]
        for c,_ in hidden:c.hide_viewport=False
        bpy.context.view_layer.update()
        make_clips(SimpleNamespace(kind=kind,rig=rig),style)
        for c,value in hidden:c.hide_viewport=value
    bpy.context.scene.frame_set(1)
    bpy.ops.wm.save_as_mainfile(filepath=str(ART/'banner-character-library.blend'))
    print('Re-baked',len(cached_clips),'animation libraries; existing geometry preserved',flush=True)

def bird(f):
    f.oval('Sparrow body',(0,0,.14),(.1,.16,.1),f.cloth,'body',16,12)
    f.oval('Sparrow head',(0,-.13,.23),(.075,.08,.07),f.trim,'head',16,12)
    f.tube('Sparrow beak',[(0,-.19,.22),(0,-.27,.22)],[.025,.001],f.gold,'head',8)
    for side,s in [('L',-1),('R',1)]:
        f.oval('Feathered wing '+side,(s*.1,.02,.16),(.045,.14,.07),f.trim,'wing_'+side,16,12)
        f.oval('Bright eye '+side,(s*.055,-.177,.25),(.012,.012,.012),f.dark,'head',12,8)
        f.tube('Perching foot '+side,[(s*.035,0,.1),(s*.035,-.03,.01)],[.009,.006],f.gold,'root',8)
    f.oval('Tail feathers',(0,.18,.12),(.07,.13,.025),f.trim,'tail',16,12)

def story_details(f,ident):
    if ident=='thorn_bound':
        for z in [.45,.1,-.25]:f.tube('Thorn-grown spine',[(0,z,1.1),(0,z+.1,1.5)],[.08,.001],f.trim,'chest',6)
    if ident in ['ash_witch','crowned_child']:
        for i in range(7):
            aa=i*math.tau/7;x,y=math.cos(aa)*.18,math.sin(aa)*.16
            f.tube('Divided crown point' if ident=='crowned_child' else 'Ash diadem',[(x,y,2),(x*1.2,y*1.2,2.18+.08*(i%2))],[.035,.001],f.gold if i<4 else f.trim,'head',6)

def build_full_library():
    figures=[]
    for id,L in looks.items():
        collection=bpy.data.collections.new(id+' character')
        bpy.context.scene.collection.children.link(collection)
        bpy.context.view_layer.active_layer_collection=bpy.context.view_layer.layer_collection.children[collection.name]
        kind='instrument' if id=='lothen' else 'serpent' if id=='leviathan' else 'bird' if id=='sparrow' else 'hound' if L['kind']=='hound' else 'humanoid'
        style=L['weapon'] if L['weapon'] in ['maul','rapier','spear','bow'] else 'staff' if L['weapon'] in ['staff','beads','chain'] else 'sword' if L['weapon']!='none' else 'unarmed'
        if kind!='humanoid':style='default'
        f=Figure(id,L,kind)
        if kind=='humanoid':humanoid(f)
        elif kind=='hound':hound(f)
        elif kind=='instrument':instrument(f)
        elif kind=='bird':bird(f)
        else:serpent(f)
        story_details(f,id)
        make_clips(f,style)
        height=.3 if kind=='bird' else 1.5 if id=='thorn_bound' else 2.9 if id=='orc_brute' else 2.4 if id.startswith('masked_eight') else 1.4 if kind=='hound' else .45 if kind=='instrument' else 1 if kind=='serpent' else round(2.2*L.get('scale',1),3)
        export_mesh(f,style,height)
        f.rig['character_id']=id;f.rig['runtime_clips']=kind+'-'+style
        figures.append(f)
        collection.hide_viewport=True

    for kind in ['short','sword','maul','staff','spear','bow','knives','oil','pistol','smg','rifle','shotgun','lmg','energy']:
        ident='weapon_'+kind;L=dict(looks['christian'],weapon=kind)
        collection=bpy.data.collections.new(ident+' attachment');bpy.context.scene.collection.children.link(collection)
        bpy.context.view_layer.active_layer_collection=bpy.context.view_layer.layer_collection.children[collection.name]
        f=Figure(ident,L,'humanoid');f.weapon(kind);export_mesh(f,'sword',2.055)
        manifest['attachments'][ident]=manifest['characters'].pop(ident)
        figures.append(f);collection.hide_viewport=True
    (OUT/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf8')
    # One editable library, not a redundant .blend for every animation/version.
    for i,f in enumerate(figures):
        f.rig.location=(i%10*3.6,i//10*3.5,0) if f.kind!='serpent' else (50,0,0)
        f.rig.hide_render=True
    bpy.context.scene.frame_set(1)
    bpy.ops.wm.save_as_mainfile(filepath=str(ART/'banner-character-library.blend'))
    print('Saved',len(looks),'original Blender characters,',len(manifest['attachments']),'equipment meshes and',len(cached_clips),'shared animation libraries',flush=True)

def add_mission_two():
    global manifest,ONLY_CLIPS
    from types import SimpleNamespace
    bpy.ops.wm.open_mainfile(filepath=str(ART/'banner-character-library.blend'))
    bpy.context.preferences.filepaths.save_version=0
    manifest=json.loads((OUT/'manifest.json').read_text(encoding='utf8'))
    ONLY_CLIPS=set(STORY_CLIPS)
    # Add only new story actions, preserving all existing geometry and combat
    # bakes. Shared actions are sampled once per compatible rig library.
    for rig in list(bpy.data.objects):
        key=rig.get('runtime_clips') if rig.type=='ARMATURE' else None
        if not key or not key.startswith('humanoid-') or key in cached_clips:continue
        hidden=[(c,c.hide_viewport) for c in rig.users_collection]
        for c,_ in hidden:c.hide_viewport=False
        bpy.context.view_layer.update()
        for name in STORY_CLIPS:
            action=bpy.data.actions.get(key+' / '+name)
            if action:bpy.data.actions.remove(action,do_unlink=True)
        make_clips(SimpleNamespace(kind='humanoid',rig=rig),key.split('-',1)[1])
        for c,value in hidden:c.hide_viewport=value
    ONLY_CLIPS=None
    for ident,L in MISSION_TWO_LOOKS.items():
        if ident in manifest['characters']:continue
        collection=bpy.data.collections.new(ident+' character');bpy.context.scene.collection.children.link(collection)
        bpy.context.view_layer.active_layer_collection=bpy.context.view_layer.layer_collection.children[collection.name]
        kind='bird' if ident=='sparrow' else 'hound' if ident=='thorn_bound' else 'humanoid'
        style='default' if kind!='humanoid' else 'staff' if L['weapon']=='staff' else 'sword' if L['weapon']!='none' else 'unarmed'
        f=Figure(ident,L,kind)
        if kind=='humanoid':humanoid(f)
        elif kind=='hound':hound(f)
        else:bird(f)
        story_details(f,ident)
        make_clips(f,style)
        height=.3 if kind=='bird' else 1.5 if kind=='hound' else round(2.2*L.get('scale',1),3)
        export_mesh(f,style,height);f.rig['character_id']=ident;f.rig['runtime_clips']=kind+'-'+style
        f.rig.location=(75+(len(manifest['characters'])%8)*3.6,(len(manifest['characters'])//8)*3.5,0);f.rig.hide_render=True;collection.hide_viewport=True
    (OUT/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf8')
    bpy.context.scene.frame_set(1);bpy.ops.wm.save_as_mainfile(filepath=str(ART/'banner-character-library.blend'))
    print('Added Mission Two cast and story actions without replacing existing models',flush=True)

if __name__ == '__main__':
    if ADD_MISSION_TWO:add_mission_two()
    elif not ANIMATIONS_ONLY:build_full_library()
