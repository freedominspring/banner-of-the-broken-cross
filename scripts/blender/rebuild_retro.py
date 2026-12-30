"""Grounded, textured retro cast; run in Blender 4.5, not system Python.

One editable library, original costumes and creatures, CC0 MakeHuman anatomy.
The existing skeletons/actions/contact sockets are deliberately not changed.
--review-only builds a small review cast and renders it without saving/exporting.
"""
import bpy, bmesh, math, json, sys, hashlib, shutil, numpy as np
from pathlib import Path
from mathutils import Vector, Matrix
sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_characters as legacy

ROOT, ART, OUT = legacy.ROOT, legacy.ART, legacy.OUT
SOURCE = ART/'source/makehuman'
REVIEW = '--review-only' in sys.argv
ONLY = next((a.split('=',1)[1].split(',') for a in sys.argv if a.startswith('--only=')),None)
FEMALE = set('natalie amara aseel egyptian_queen tavern_seamstress disciple_mary basement_elder salome ash_witch modern_parent medieval_mother onion_seller widow mourner'.split())
OLD = set('bard teacher king_charles basement_elder disciple_peter disciple_andrew widow councilor copyist nicanor'.split())
CHILD = set('basement_youth crowned_child modern_child medieval_child'.split())
MODERN = set('modern_parent modern_child modern_shopper modern_driver cafe_server cafe_barista basement_youth basement_friend basement_machinist'.split())
ARMORED = set('wayward aseel stone dominion_guard gate_soldier tavern_watchman injured_scout'.split())
ROBES = set('teacher bard magisterium_priest egyptian_queen arabian_king ash_witch councilor disciple_mary mourner widow'.split())
CAPES = set('wayward bard aseel stone amara kayfa walter dominion_guard ash_witch'.split())
BEARDS = set('bard teacher king_charles disciple_peter disciple_andrew edmund nicanor copyist arabian_king'.split())

def clamp(v, lo=0, hi=1): return max(lo, min(hi, v))
def lerp(a,b,t): return a+(b-a)*t
def hash01(name): return int(hashlib.sha256(name.encode()).hexdigest()[:8],16)/0xffffffff
def linear(c): return c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4

# Deliberately a material atlas, not rendered-person billboards. Each triangle's
# UV island is inset to keep unrelated tiles out of its mip footprint.
def prepare_atlas():
    image=bpy.data.images.load(str(ART/'retro-material-atlas.png'),check_existing=True)
    image.colorspace_settings.name='Non-Color';image.scale(2048,2048)
    pixels=np.empty(2048*2048*4,dtype=np.float32);image.pixels.foreach_get(pixels);pixels=pixels.reshape(2048,2048,4)
    pixels[:,:,:3]=np.clip(.91+(pixels[:,:,:3]-.55)*.85,.3,1);pixels[:,:,3]=1
    pixels[0:512,1536:2048,:3]=.94+(pixels[0:512,1536:2048,:3]-.8)*.08
    combined=np.ones((4096,4096,4),dtype=np.float32);combined[2048:4096,0:2048]=pixels
    for i,name in enumerate(['young_caucasian_male','young_caucasian_female','old_caucasian_male','old_caucasian_female']):
        path=next((SOURCE/'skins'/name).glob('*diffuse.png'))
        skin=bpy.data.images.load(str(path),check_existing=True);skin.colorspace_settings.name='Non-Color';skin.scale(1024,1024)
        data=np.empty(1024*1024*4,dtype=np.float32);skin.pixels.foreach_get(data);data=data.reshape(1024,1024,4)
        data[:,:,:3]=np.clip(data[:,:,:3]/np.array([.76,.62,.53],dtype=np.float32)*.87,.13,1);data[:,:,3]=1
        x=2048+(i%2)*1024;y=2048+(i//2)*1024;combined[y:y+1024,x:x+1024]=data
    for i,name in enumerate(['short01','short02','long01','ponytail01']):
        hair=bpy.data.images.load(str(SOURCE/'hair'/name/(name+'_diffuse.png')),check_existing=True);hair.colorspace_settings.name='Non-Color';hair.scale(1024,1024)
        data=np.empty(1024*1024*4,dtype=np.float32);hair.pixels.foreach_get(data);data=data.reshape(1024,1024,4)
        gray=np.mean(data[:,:,:3],axis=2);data[:,:,:3]=np.clip(.32+gray[:,:,None]*1.35,.08,1)
        combined[0:1024,i*1024:(i+1)*1024]=data
    result=bpy.data.images.get('Banner shared original material atlas') or bpy.data.images.new('Banner shared original material atlas',width=4096,height=4096,alpha=True)
    # A fresh image defaults to sRGB. Set it explicitly before writing too,
    # so reusing a packed Non-Color image in a partial rebuild is identical.
    result.colorspace_settings.name='sRGB'
    result.pixels.foreach_set(combined.ravel());result.filepath_raw=str(OUT/'character-materials.png');result.file_format='PNG';result.save()
    result.colorspace_settings.name='Non-Color';result.pack()
    return result

ATLAS=None

def texture_material(mat,tile,rect=None,cutout=False):
    mat['atlas_tile']=tile
    if rect:mat['atlas_rect']=rect
    nodes=mat.node_tree.nodes;links=mat.node_tree.links;p=nodes.get('Principled BSDF')
    for n in list(nodes):
        if n.type not in ['BSDF_PRINCIPLED','OUTPUT_MATERIAL']:nodes.remove(n)
    vc=nodes.new('ShaderNodeVertexColor');vc.layer_name='Albedo'
    tex=nodes.new('ShaderNodeTexImage');tex.image=ATLAS;tex.interpolation='Linear';tex.extension='EXTEND'
    mult=nodes.new('ShaderNodeMixRGB');mult.blend_type='MULTIPLY';mult.inputs[0].default_value=1
    links.new(vc.outputs['Color'],mult.inputs[1]);links.new(tex.outputs['Color'],mult.inputs[2]);links.new(mult.outputs[0],p.inputs['Base Color'])
    if cutout:links.new(tex.outputs['Alpha'],p.inputs['Alpha'])
    # Real rough cloth and worn metal, not glossy plastic skin.
    bump=nodes.new('ShaderNodeBump');bump.inputs['Strength'].default_value=.10 if tile!=15 else .025;bump.inputs['Distance'].default_value=.008
    links.new(tex.outputs['Color'],bump.inputs['Height']);links.new(bump.outputs['Normal'],p.inputs['Normal'])
    return mat

def make_mat(name,color,tile,rough=.8,metal=0,cloth=False,glow=0):
    return texture_material(legacy.material(name,color,rough,metal,glow,cloth),tile)

def uv_tile(u,v,tile):
    return ((tile%4+.025+.95*clamp(u))/8, .5+(3-tile//4+.025+.95*clamp(v))/8)

def torso_weights(p):
    z=p.z
    if z<1.06:return {'hips':1}
    if z<1.30:
        t=(z-1.06)/.24;return {'hips':1-t,'spine':t}
    t=clamp((z-1.30)/.23);return {'spine':1-t,'chest':t}

def segment_weights(p,segments):
    distances=[]
    for name,a,b in segments:
        a,b=Vector(a),Vector(b);ab=b-a;t=clamp((p-a).dot(ab)/ab.length_squared)
        distances.append(((p-(a+t*ab)).length,name,t))
    distances.sort();best=distances[:2]
    if best[1][0]-best[0][0]>.045:return {best[0][1]:1}
    a=1/(.015+best[0][0])**4;b=1/(.015+best[1][0])**4
    return {best[0][1]:a/(a+b),best[1][1]:b/(a+b)}

def body_weights(p):
    s='L' if p.x<0 else 'R';a=abs(p.x)
    if p.z>1.66:
        jaw=clamp((1.775-p.z)/.075)*.72 if p.y<-.10 and a<.10 else 0
        return {'head':1-jaw,'jaw':jaw}
    if p.z>1.56 and a<.15:
        t=clamp((p.z-1.56)/.10);return {'neck':1-t,'head':t}
    if a>.27 and p.z>.75:
        x=-1 if s=='L' else 1
        return segment_weights(p,[(f'arm_{s}',(x*.29,0,1.52),(x*.47,0,1.19)),(f'forearm_{s}',(x*.47,0,1.19),(x*.52,-.055,.91)),(f'hand_{s}',(x*.52,-.055,.91),(x*.52,-.07,.79))])
    if p.z<.95:
        x=-1 if s=='L' else 1
        return segment_weights(p,[(f'thigh_{s}',(x*.145,0,.96),(x*.17,-.025,.53)),(f'shin_{s}',(x*.17,-.025,.53),(x*.17,0,.11)),(f'foot_{s}',(x*.17,0,.11),(x*.17,-.19,.07))])
    return torso_weights(p)

class Figure(legacy.Figure):
    def __init__(self,ident,look,kind):
        super().__init__(ident,look,kind);self.textured=True
        # Separate textured material instances preserve identity/tint channels.
        for attr,tile in [('cloth',1),('trim',0),('skin',15),('hair',6),('iron',3),('steel',3),('gold',5),('leather',2),('dark',15),('ivory',9)]:
            texture_material(getattr(self,attr),tile)
        self.skin['roughness']=.86;self.skin.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value=.86
        for mat,rough in [(self.iron,.72),(self.steel,.50),(self.gold,.59)]:
            mat['roughness']=rough;mat.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value=rough
        self.mail=make_mat(ident+' linked mail','#7b7e79',4,.8,.35)
        self.brocade=make_mat(ident+' embroidered cloth',look['accent'],12,.86,cloth=True)
        self.fur=make_mat(ident+' textured pelt',look['body'],7,.95)
        self.scale_mat=make_mat(ident+' overlapping scales',look['body'],8,.78)
    def finish(self,obj,mat,uvs=None,colors=None):
        me=obj.data;tile=int(mat.get('atlas_tile',15))
        if not me.uv_layers:me.uv_layers.new(name='Atlas')
        me.color_attributes.new(name='Albedo',type='BYTE_COLOR',domain='CORNER')
        # Adding a custom-data layer can invalidate other layer RNA pointers.
        # Acquire both only after all allocations (also important headlessly).
        layer=me.uv_layers.active;ca=me.color_attributes['Albedo']
        # Existing sphere/weapon helpers receive stable box-projected islands.
        # Custom anatomy/garments use their own continuous coordinates below.
        for poly in me.polygons:
            normal=poly.normal;axis=max(range(3),key=lambda k:abs(normal[k]));axes=[k for k in range(3) if k!=axis]
            for li in poly.loop_indices:
                vi=me.loops[li].vertex_index;p=me.vertices[vi].co
                if uvs is not None:u,v=uvs[vi]
                elif me.uv_layers and len(me.uv_layers)>1:u,v=layer.data[li].uv
                else:u,v=(p[axes[0]]*2)%1,(p[axes[1]]*2)%1
                rect=mat.get('atlas_rect')
                layer.data[li].uv=(rect[0]+(.003+.994*clamp(u))*rect[2],rect[1]+(.003+.994*clamp(v))*rect[3]) if rect else uv_tile(u,v,tile)
                color=colors[vi] if colors is not None else mat.diffuse_color[:3]
                ca.data[li].color_srgb=(*color,1)
        me.color_attributes.active_color=ca;me.update()
        return obj
    def bind(self,obj,mat,bone,weights=None):
        obj=super().bind(obj,mat,bone,weights)
        # legacy helpers have no exportable UVs; supply them once here.
        return self.finish(obj,mat)
    def mesh(self,name,verts,faces,mat,bone='head',weights=None,uvs=None,colors=None):
        me=bpy.data.meshes.new(name);me.from_pydata(verts,[],faces);me.update()
        obj=bpy.data.objects.new(name,me);bpy.context.collection.objects.link(obj)
        # Avoid double Albedo creation in bind override.
        super().bind(obj,mat,bone,weights)
        self.finish(obj,mat,uvs,colors)
        if name in ['anatomical face neck and hands','fitted scalp and hairline','anatomically tailored shirt','sculpted facial hair']:
            bm=bmesh.new();bm.from_mesh(me);bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.000001);bm.normal_update();bm.to_mesh(me);bm.free();me.update()
        return obj
    def loft(self,name,rings,mat,bone='hips',weights=None,sides=32,fold=0):
        verts=[];faces=[];uv=[]
        # rings: center xyz, radius x, radius y; principal axis Z.
        for j,(x,y,z,rx,ry) in enumerate(rings):
            for i in range(sides+1):
                a=i*math.tau/sides;r=1+fold*math.sin(a*9+.6*j)+fold*.4*math.sin(a*17-j*.3)
                verts.append((x+math.cos(a)*rx*r,y+math.sin(a)*ry*r,z));uv.append((i/sides,j/(len(rings)-1)))
        for j in range(len(rings)-1):
            for i in range(sides):
                a=j*(sides+1)+i;faces.append((a,a+1,a+sides+2,a+sides+1))
        return self.mesh(name,verts,faces,mat,bone,weights,uv)
    def ribbon(self,name,points,widths,mat,bone='head',weights=None):
        verts=[];uv=[];faces=[]
        for i,point in enumerate(points):
            p=Vector(point);t=Vector(points[min(i+1,len(points)-1)])-Vector(points[max(0,i-1)])
            normal=Vector((p.x,p.y,0)).normalized() if abs(p.x)+abs(p.y)>.01 else Vector((0,-1,0))
            side=t.cross(normal).normalized();wid=widths[i] if isinstance(widths,list) else widths
            for k in [-1,0,1]:
                verts.append(p+side*wid*k+normal*(.002 if k==0 else 0));uv.append(((k+1)/2,i/(len(points)-1)))
        for j in range(len(points)-1):
            for k in range(2):a=j*3+k;faces.append((a,a+1,a+4,a+3))
        return self.mesh(name,verts,faces,mat,bone,weights,uv)

# The pinned source OBJ includes anatomical landmarks as non-rendered helpers.
# Use them for fitting; only 'body' polygons become visible anatomy.
def read_base():
    verts=[];uv=[];groups={};group=None
    for line in (SOURCE/'base.obj').read_text().splitlines():
        fields=line.split()
        if not fields:continue
        if fields[0]=='v':verts.append(Vector(tuple(map(float,fields[1:4]))))
        elif fields[0]=='vt':uv.append(tuple(map(float,fields[1:3])))
        elif fields[0]=='g':group=fields[1];groups[group]=[]
        elif fields[0]=='f':groups[group].append([tuple(int(v)-1 for v in p.split('/')[:2]) for p in fields[1:]])
    targets={}
    for path in SOURCE.glob('*.target'):
        targets[path.stem]={int(a[0]):Vector(tuple(map(float,a[1:4]))) for line in path.read_text().splitlines() if line and line[0].isdigit() for a in [line.split()]}
    return verts,uv,groups,targets

BASE,BASE_UV,GROUPS,TARGETS=read_base()

def morph(ident):
    sex='female' if ident in FEMALE else 'male';age='child' if ident in CHILD else 'old' if ident in OLD else 'young'
    key=sex+'-'+age
    return [v+TARGETS[key].get(i,Vector()) for i,v in enumerate(BASE)]

def center(vs,group):
    ids={v for face in GROUPS[group] for v,_ in face};return sum((vs[i] for i in ids),Vector())/len(ids)

def fitted(vs,ident,orc):
    miny=min(vs[v].y for face in GROUPS['body'] for v,_ in face)
    top=max(vs[v].y for face in GROUPS['body'] for v,_ in face)
    shoulder=center(vs,'joint-l-shoulder');elbow=center(vs,'joint-l-elbow');hand=center(vs,'joint-l-hand');finger=center(vs,'joint-l-finger-3-4')
    pelvis=center(vs,'joint-pelvis');knee=center(vs,'joint-l-knee');ankle=center(vs,'joint-l-ankle');head=center(vs,'joint-head')
    zknots=[(miny,0),(ankle.y,.11),(knee.y,.53),(pelvis.y,1.02),(shoulder.y,1.52),(head.y,1.77),(top,1.963)]
    width=1.13 if orc else 1.05 if ident in ['edmund','stone'] else .96 if ident in FEMALE else 1
    variation=hash01(ident)
    def transform(p):
        # Fit only arm vertices to arm segments; torso/face remain coherent.
        ax=abs(p.x);side=1 if p.x>=0 else -1
        arm_region=ax>1.55 and p.y<shoulder.y+.10 and p.y>pelvis.y-.45
        if arm_region:
            native=Vector((ax,p.y,p.z));joints=[shoulder,elbow,hand,finger]
            destinations=[Vector((.29,0,1.52)),Vector((.47,0,1.19)),Vector((.52,-.055,.91)),Vector((.52,-.07,.79))]
            distances=[]
            for j in range(3):
                ab=joints[j+1]-joints[j];t=clamp((native-joints[j]).dot(ab)/ab.length_squared);q=joints[j]+ab*t
                dst=destinations[j+1]-destinations[j]
                # Anatomical radial thickness independent of segment length.
                radial=(native-q);rot=ab.rotation_difference(Vector((dst.x,dst.z,-dst.y)))
                radial=rot@radial*.113
                mapped=destinations[j]+dst*t+Vector((radial.x,-radial.z,radial.y))
                if j==2 and legacy.looks[ident]['weapon']!='none':
                    mapped.z+=.060*clamp((t-.38)/.62)**1.5
                    mapped.y+=.040*math.sin(t*math.pi)-.028*t
                distances.append(((native-q).length,mapped))
            distances.sort(key=lambda p:p[0]);return Vector((distances[0][1].x*side,distances[0][1].y,distances[0][1].z))
        z=lerp(zknots[-2][1],zknots[-1][1],(p.y-zknots[-2][0])/(zknots[-1][0]-zknots[-2][0])) if p.y>top else 0
        for (a,za),(b,zb) in zip(zknots,zknots[1:]):
            if a<=p.y<=b:z=lerp(za,zb,(p.y-a)/(b-a));break
        x=p.x*.112*width;y=-p.z*.112
        if z>1.67:
            # Small unique cheek/jaw/nose variations, never random per build.
            x*=.97+.06*variation
            if y<-.12:y-=.004*(variation-.5)
            if orc:
                x*=1.12;y-=.012*max(0,1-abs(z-1.78)/.07)
        if z<1.0:
            # Match stance to original hip/knee/ankle sockets instead of MH's
            # wider ankle stance; keep planted soles exactly at ground height.
            factor=lerp(.79,1,clamp((z-.11)/.85));x*=factor
        return Vector((x,y,z))
    return transform

def fitted_hair(f,vs,fit,name):
    directory=SOURCE/'hair'/name;positions=[];uv=[];faces=[]
    for line in (directory/(name+'.obj')).read_text().splitlines():
        a=line.split()
        if not a:continue
        if a[0]=='v':positions.append(Vector(tuple(map(float,a[1:4]))))
        elif a[0]=='vt':uv.append(tuple(map(float,a[1:3])))
        elif a[0]=='f':faces.append([tuple(int(v)-1 for v in token.split('/')[:2]) for token in a[1:]])
    mappings=[];scales=[1,1,1];reading=False
    for line in (directory/(name+'.mhclo')).read_text().splitlines():
        a=line.split()
        if not a or a[0].startswith('#'):continue
        if a[0] in ['x_scale','y_scale','z_scale']:
            axis='xyz'.index(a[0][0]);scales[axis]=abs(vs[int(a[1])][axis]-vs[int(a[2])][axis])/float(a[3])
        if a[0]=='verts':reading=True;continue
        if reading and len(mappings)<len(positions):
            if len(a)==9:
                ids=list(map(int,a[:3]));weights=list(map(float,a[3:6]));offset=Vector([float(a[6+k])*scales[k] for k in range(3)])
                mappings.append(sum((vs[i]*w for i,w in zip(ids,weights)),Vector())+offset)
            elif len(a)==1 and a[0].isdigit():mappings.append(vs[int(a[0])].copy())
    if len(mappings)!=len(positions):raise RuntimeError('Incomplete hair fitting map: '+name)
    verts=[];polys=[];coords=[];lookup={}
    for face in faces:
        indices=[]
        for vi,ti in face:
            key=(vi,ti)
            if key not in lookup:
                lookup[key]=len(verts);verts.append(fit(mappings[vi]));coords.append(uv[ti])
            indices.append(lookup[key])
        polys.append(indices)
    slot=['short01','short02','long01','ponytail01'].index(name)
    hair_mat=legacy.material(f.id+' fitted '+name,f.look.get('hair','#211b18'),.94)
    texture_material(hair_mat,6,(slot*.25,0,.25,.25),True)
    f.mesh('fitted textured '+name+' hair',verts,polys,hair_mat,'head',uvs=coords)

def anatomical_skin(f,vs,fitted_vs):
    ident=f.id
    skin_slot=(2 if ident in OLD else 0)+(1 if ident in FEMALE else 0)
    texture_material(f.skin,15,(.5+(skin_slot%2)*.25,.5+(skin_slot//2)*.25,.25,.25))
    variation=hash01(ident);skin=tuple(f.skin.diffuse_color[:3])
    # Exposed anatomical skin only. No hidden nude body under every costume.
    verts=[];faces=[];uv=[];colors=[]
    for face in GROUPS['body']:
        points=[fitted_vs[i] for i,_ in face];p=sum(points,Vector())/len(points)
        if not (p.z>1.62 and (p.z>1.72 or abs(p.x)<.11) and abs(p.x)<.24 or abs(p.x)>.42 and .75<p.z<.96):continue
        indices=[]
        for (vi,ti),p in zip(face,points):
            if 1.62<p.z<1.70 and (abs(p.x)>.08 or p.y>-.10):
                p=Vector((clamp(p.x,-.064,.064),clamp(p.y,-.058,.072),p.z))
            indices.append(len(verts));verts.append(p);uv.append(BASE_UV[ti])
            # Vertex-painted cheeks, lips, beard shadow and orbital shading.
            warmth=math.exp(-((abs(p.x)-.075)/.04)**2-((p.z-1.80)/.035)**2)*clamp((-p.y-.09)/.06)
            lip=math.exp(-(p.x/.042)**4-((p.z-1.753)/.009)**4)*clamp((-p.y-.10)/.035)
            orbital=math.exp(-((abs(p.x)-.037)/.029)**2-((p.z-1.82)/.020)**2)*clamp((-p.y-.07)/.07)
            c=[clamp(skin[k]*(1-.16*orbital)+warmth*[.025,-.012,-.013][k]+lip*[.025,-.09,-.08][k]) for k in range(3)]
            colors.append(c)
        faces.append(tuple(indices))
    f.mesh('anatomical face neck and hands',verts,faces,f.skin,'head',body_weights,uv,colors)

def humanoid(f):
    print('ANATOMY START',f.id,flush=True)
    ident=f.id;orc=f.look['kind']=='orc';robe=ident in ROBES or f.look['kind'] in ['robe','masked','boss'];armored=ident in ARMORED or orc or f.look['kind'] in ['masked','boss']
    vs=morph(ident);fit=fitted(vs,ident,orc);fitted_vs=[fit(v) for v in vs]
    anatomical_skin(f,vs,fitted_vs)
    neck_mat=make_mat(ident+' neck complexion',f.look['skin'],15,.9)
    f.loft('neck beneath collar',[(0,.015,1.545,.08,.079),(0,.012,1.63,.072,.078),(0,.01,1.735,.070,.074)],neck_mat,'neck',sides=28)
    print('ANATOMY MESH',f.id,flush=True)
    # Recessed eyes with colored irises. Not white balls stuck to a sphere.
    for side,s in [('L',-1),('R',1)]:
        eye=fit(center(vs,'joint-l-eye' if s>0 else 'joint-r-eye'))
        print('EYE',side,list(eye),flush=True)
        # An almond-shaped corneal surface lies inside the anatomical socket;
        # the old full spheres protruded and produced a wide-eyed toy stare.
        ev=[(eye.x,eye.y-.021,eye.z)];ef=[];eu=[(.5,.5)]
        for i in range(33):
            a=i*math.tau/32;x=math.cos(a)*.023;z=math.sin(a)*.008
            ev.append((eye.x+x,eye.y-.014+abs(x)*.15,eye.z+z));eu.append((x/.05+.5,z/.022+.5))
        for i in range(32):ef.append((0,i+1,i+2))
        f.mesh('recessed almond eye '+side,ev,ef,make_mat('warm sclera','#aaa595',15,.85),'head',uvs=eu)
        iris=Vector((eye.x,eye.y-.019,eye.z))
        eye_color='#627c65' if ident=='natalie' else '#68838c' if ident in ['wayward','bard'] else '#7e331e' if orc else '#6b5540'
        f.oval('iris '+side,iris,(.0075,.0018,.0075),make_mat(ident+' iris',eye_color,15,.8),'head',16,8)
        f.oval('pupil '+side,iris+Vector((0,-.0015,0)),(.0036,.001,.0045),f.dark,'head',12,6)
        print('EYE PUPIL',side,flush=True)
        for upper in [True,False]:
            points=[]
            for i in range(13):
                a=(i/12*math.pi)+(0 if upper else math.pi)
                x=math.cos(a)*.024;z=math.sin(a)*(.009 if upper else .008)
                points.append((eye.x+x,eye.y-.014+abs(x)*.15,eye.z+z))
            f.tube('defined eyelid '+side,points,.0018,f.skin,'head',6)
        browz=eye.z+.023
        f.ribbon('sculpted eyebrow '+side,[(eye.x-s*.025,eye.y-.012,browz-.002),(eye.x,eye.y-.019,browz+.003),(eye.x+s*.029,eye.y-.006,browz-.004)],[.002,.003,.0015],f.hair)
    # Fitted, alpha-cut hair geometry follows each morphed head.
    hair_style='ponytail01' if ident=='natalie' else 'long01' if ident in FEMALE or ident in ['bard','teacher','kayfa','walter','arabian_king'] else 'short02' if ident in ['christian','edmund','tomas'] else 'short01'
    fitted_hair(f,vs,fit,hair_style)
    print('HAIR MESH',f.id,flush=True)
    if ident in BEARDS:
        bv=[];bf=[];bu=[];length=.065 if ident in ['bard','teacher','arabian_king'] else .012
        for face in GROUPS['body']:
            ps=[fitted_vs[i] for i,_ in face];p=sum(ps,Vector())/len(ps)
            if not (1.67<p.z<(1.795 if abs(p.x)>.07 else 1.766) and p.y<.005 and abs(p.x)<.115):continue
            if abs(p.x)<.048 and 1.741<p.z<1.765 and p.y<-.10:continue
            ix=[]
            for p in ps:
                q=p.copy();q.x*=1.025;q.y-=.006;q.z-=clamp((1.74-p.z)/.07)*length
                ix.append(len(bv));bv.append(q);bu.append((clamp(q.x*4+.5),clamp((q.z-1.55)*4)))
            bf.append(ix)
        f.mesh('sculpted facial hair',bv,bf,f.hair,'head',uvs=bu)
    # Tailored body: modeled folds, seams, actual neck opening and separate
    # sleeves/boots; NPCs are not all caped adventurers.
    broad=1.16 if orc or ident=='edmund' else .96 if ident in FEMALE else 1
    torso=[(0,0,.91,.245,.155),(0,0,1.00,.224,.16),(0,0,1.09,.215,.15),(0,0,1.21,.235,.16),(0,0,1.36,.255,.175),(0,0,1.48,.27,.16),(0,0,1.55,.245,.142),(0,0,1.59,.13,.105),(0,0,1.615,.083,.079)]
    torso=[(x,y,z,rx*broad,ry) for x,y,z,rx,ry in torso]
    f.loft('tailored folded upper garment',torso,f.cloth,weights=torso_weights,fold=.032)
    if robe:
        f.loft('layered robe skirt',[(0,0,z,rx*broad,ry) for z,rx,ry in [(.12,.35,.22),(.25,.34,.21),(.44,.31,.20),(.67,.29,.19),(.86,.27,.17),(1.02,.23,.16)]],f.cloth,weights=lambda p:{'hips':1},fold=.07)
        f.loft('embroidered hem',[(0,0,.12,.352*broad,.222),(0,0,.175,.35*broad,.222)],f.brocade,fold=.055)
    else:
        low=.945 if ident in MODERN else .81
        f.loft('jacket waistband' if ident in MODERN else 'split tunic lower hem',[(0,0,low,.26*broad,.17),(0,0,(low+1)/2,.25*broad,.165),(0,0,1.00,.235*broad,.163)],f.cloth,weights=torso_weights,fold=.045)
    for side,s in [('L',-1),('R',1)]:
        arm=[(s*.27,0,1.52),(s*.35,0,1.43),(s*.415,0,1.31),(s*.47,0,1.19),(s*.49,-.03,1.08),(s*.515,-.05,.965)]
        radii=[.105,.102,.087,.078,.071,.057]
        f.tube('tailored sleeve '+side,arm,radii,f.cloth,'arm_'+side,20,body_weights)
        f.tube('stitched cuff '+side,[(s*.511,-.05,.983),(s*.517,-.05,.952)],[.059,.058],f.trim,'forearm_'+side,20)
        leg=[(s*.145,0,.98),(s*.15,0,.83),(s*.167,-.02,.65),(s*.17,-.025,.53),(s*.17,-.01,.42),(s*.17,0,.17)]
        trousers=f.leather if orc else make_mat(ident+' trousers','#353d4a' if ident in MODERN else '#514b42',1,.94,cloth=True)
        f.tube('shaped trouser leg '+side,leg,[.123,.12,.105,.083,.08,.068],trousers,'thigh_'+side,20,body_weights)
        f.loft('fitted leather boot '+side,[(s*.17,-.055,.035,.082,.15),(s*.17,-.061,.075,.085,.153),(s*.17,-.02,.13,.069,.093),(s*.17,0,.23,.069,.064),(s*.17,0,.37,.079,.068)],f.leather,'shin_'+side,weights=body_weights,fold=.018)
        for j in range(3):
            f.ribbon('boot cross stitch '+side,[(s*.17-.026,-.092,.14+j*.05),(s*.17+.026,-.092,.16+j*.05)],.003,f.trim,'shin_'+side)
        f.loft('stitched boot sole '+side,[(s*.17,-.061,.025,.087,.157),(s*.17,-.061,.045,.087,.157)],f.dark,'foot_'+side)
        if armored:
            f.loft('shaped vambrace '+side,[(s*.48,-.012,1.16,.084,.078),(s*.50,-.03,1.04,.078,.071),(s*.515,-.05,.98,.065,.063)],f.iron,'forearm_'+side,sides=16)
            f.loft('curved greave '+side,[(s*.17,0,.18,.073,.071),(s*.17,-.01,.33,.085,.083),(s*.17,-.023,.48,.086,.087)],f.iron,'shin_'+side,sides=16)
    f.loft('waist leather belt',[(0,0,.997,.244*broad,.169),(0,0,1.045,.239*broad,.165)],f.leather)
    f.box('small forged buckle',(0,-.176,1.02),(.068,.018,.053),f.gold,'hips',.008)
    if ident in MODERN:f.ribbon('jacket zipper',[(0,-.166,1.08),(0,-.18,1.37),(0,-.10,1.58)],.003,f.steel,'chest',torso_weights)
    else:
        for j in range(5):f.oval('tunic button',(0,-.181,1.12+j*.073),(.007,.005,.008),f.gold,'chest',8,6)
    f.loft('fitted standing collar',[(0,0,1.575,.105,.09),(0,0,1.605,.095,.082),(0,0,1.62,.09,.078)],f.trim,'neck',sides=32)
    if armored:armor(f,broad,orc)
    else:
        f.ribbon('travel satchel strap',[(-.20,-.125,1.51),(-.12,-.181,1.38),(.05,-.177,1.20),(.22,-.16,1.04)],.018,f.leather,'chest',torso_weights)
        f.loft('soft leather pouch',[(.25,0,.89,.055,.059),(.25,0,.93,.078,.068),(.25,0,1.04,.074,.065),(.25,0,1.065,.062,.06)],f.leather)
    if ident in CAPES or f.look['kind'] in ['masked','boss']:
        cape(f)
    if ident in ['christian','teacher','magisterium_priest']:
        f.tube('pendant cord',[(-.06,-.085,1.59),(0,-.192,1.39),(.06,-.085,1.59)],.003,f.leather,'chest',6)
        f.box('cross pendant stem',(0,-.20,1.38),(.013,.01,.075),f.gold,'chest',.003)
        f.box('cross pendant arms',(0,-.201,1.397),(.047,.01,.012),f.gold,'chest',.003)
    if ident=='natalie':
        f.ribbon('recognizable orange scarf',[(-.10,-.075,1.59),(0,-.115,1.59),(.10,-.075,1.59),(.15,.07,1.48),(.19,.13,1.24)],[.028,.03,.03,.035,.02],f.trim,'chest')
    if ident in ['edmund','baker','cafe_server','cafe_barista']:
        f.ribbon('work apron',[(0,-.188,1.46),(0,-.199,1.26),(0,-.191,1.02),(0,-.191,.79)],[.13,.14,.18,.19],f.trim,'chest',torso_weights)
    if ident in ['wayward','king_charles','arabian_king','egyptian_queen','crowned_child']:
        f.tube('fitted royal circlet',[(math.cos(i*math.tau/40)*.122,math.sin(i*math.tau/40)*.102+.008,1.922) for i in range(41)],.008,f.gold,'head',8)
        for s in [-1,0,1]:f.tube('circlet leaf',[(s*.04,-.097,1.921),(s*.04,-.101,1.958)],[.012,.001],f.gold,'head',8)
    if ident=='ash_witch':
        for j in range(7):
            a=j*math.tau/7;f.tube('charred thorn diadem',[(math.cos(a)*.12,math.sin(a)*.10,1.92),(math.cos(a)*.15,math.sin(a)*.12,2.01)],[.008,.001],f.iron,'head',6)
    if ident=='bard':
        f.loft('carved lute body',[(.27,-.20,1.01,.018,.014),(.27,-.20,1.04,.11,.055),(.27,-.20,1.16,.12,.06),(.27,-.20,1.26,.065,.04),(.27,-.20,1.30,.035,.027)],make_mat('lute warm wood','#745037',14,.85),'hips')
        f.tube('lute neck',[(.27,-.20,1.24),(.25,-.21,1.53)],[.025,.023],f.leather,'hips',8)
        for j in range(5):f.tube('lute string',[(.25+j*.007,-.264,1.06),(.235+j*.007,-.235,1.52)],.0014,f.ivory,'hips',4)
    if orc:
        for s in [-1,1]:
            f.tube('lower jaw tusk',[(s*.052,-.151,1.74),(s*.065,-.168,1.77),(s*.068,-.163,1.80)],[.014,.011,.001],f.ivory,'head',10)
            f.tube('pointed scarred ear',[(s*.115,.015,1.825),(s*.163,.045,1.867),(s*.20,.055,1.91)],[.024,.018,.001],f.skin,'head',10)
    mask=f.look.get('mask','wolf' if f.look['kind'] in ['masked','boss'] else None)
    if mask:animal_mask(f,mask)
    f.weapon(f.look['weapon'])
    f.rig['anatomy_source']='MakeHuman hm08 CC0, fitted to Banner skeleton'
    f.rig['costume_class']='modern' if ident in MODERN else 'armored' if armored else 'robe' if robe else 'traveler'
    polish_humanoid(f)

def polish_humanoid(f):
    """The same final fitting pass applies to source and incremental exports."""
    if f.rig.get('fitting_revision')=='2':return
    for obj in f.objects:
        me=obj.data
        part=obj.name+' '+me.name
        if 'tailored sleeve ' in part:
            side=-1 if 'sleeve L' in part else 1
            # Bury the closed root inside the chest, not above the shoulder.
            for v in me.vertices:
                ring=v.index//20
                if ring==0:v.co.x-=side*.060;v.co.z-=.050
                elif ring==1:v.co.x-=side*.050;v.co.z+=.020
            for group in obj.vertex_groups:group.remove(list(range(len(me.vertices))))
            for v in me.vertices:
                for name,w in body_weights(v.co).items():
                    if w>.0001:obj.vertex_groups[name].add([v.index],w,'REPLACE')
        elif 'tailored folded upper garment' in part:
            for v in me.vertices:
                if v.co.z>1.61:v.co.z+=.030
                elif v.co.z>1.58:v.co.z+=.025
        elif 'fitted standing collar' in part:
            for v in me.vertices:v.co.z+=.030
        elif 'recessed almond eye ' in part:
            center=me.vertices[0].co.copy()
            for v in me.vertices:
                v.co.x=center.x+(v.co.x-center.x)*.85
                v.co.z=center.z+(v.co.z-center.z)*.88
            me.vertices[0].co.y+=.004
        elif ' iris ' in part or ' pupil ' in part:
            obj.location.y-=.006
        elif 'defined eyelid ' in part:
            # A full skin-UV projection here sampled unrelated face highlights.
            # Neutral surface + the skin's dye avoids bright painted eye rims.
            for loop in me.uv_layers.active.data:loop.uv=uv_tile(.5,.5,15)
            mat=next((m for m in bpy.data.materials if m.name==f.id+' neck complexion'),None)
            if mat:me.materials[0]=mat
        me.update()
        head=obj.vertex_groups.get('head')
        if head:
            jaw=obj.vertex_groups.get('jaw') or obj.vertex_groups.new(name='jaw')
            for v in me.vertices:
                current=next((g.weight for g in v.groups if g.group==head.index),0)
                if current<.999:continue
                p=obj.matrix_local@v.co
                w=clamp((1.775-p.z)/.075)*.72 if 1.66<p.z<1.775 and p.y<-.10 and abs(p.x)<.10 else 0
                if w>0:head.add([v.index],1-w,'REPLACE');jaw.add([v.index],w,'REPLACE')
    f.rig['fitting_revision']='2'

def cape(f):
    verts=[];faces=[];uv=[];cols=20;rows=12
    for j in range(rows+1):
        t=j/rows;z=1.53-t*1.03;width=lerp(.23,.37,t)
        for i in range(cols+1):
            a=i/cols*2-1;x=a*width;y=.15+.12*t+.026*math.cos(a*math.pi*5)*t
            verts.append((x,y,z+.018*math.sin(a*7)*t));uv.append((i/cols,1-t))
    for j in range(rows):
        for i in range(cols):a=j*(cols+1)+i;faces.append((a,a+1,a+cols+2,a+cols+1))
    def weights(p):
        t=clamp((1.15-p.z)/.62);return {'cape1':1-t,'cape2':t}
    f.mesh('weighted pleated traveling cloak',verts,faces,f.trim,'cape1',weights,uv)

def armor(f,broad,orc):
    # Fitted cuirass panels have a real neckline, waist taper and curved chest.
    f.loft('linked mail shirt',[(0,0,1.02,.25*broad,.177),(0,0,1.20,.26*broad,.18),(0,0,1.40,.29*broad,.19),(0,0,1.52,.255*broad,.153)],f.mail,weights=torso_weights,fold=.01)
    f.loft('waisted forged cuirass',[(0,-.005,1.10,.247*broad,.181),(0,-.005,1.20,.27*broad,.195),(0,-.005,1.35,.296*broad,.207),(0,-.005,1.45,.287*broad,.19),(0,-.005,1.50,.25*broad,.162)],f.iron,'chest',torso_weights,sides=24)
    for s,side in [(-1,'L'),(1,'R')]:
        # Dished pauldrons, not balls with rectangular slabs attached.
        rings=[(s*.28,0,1.63,.008,.008),(s*.28,0,1.605,.095,.11)]+[(s*(.28+.012*j),0,1.57-.045*j,.128-.012*j,.15-.008*j) for j in range(4)]
        f.loft('articulated dished pauldron '+side,rings,f.iron,'arm_'+side,sides=20)
        for j in range(3):
            z=1.535-j*.045
            f.ribbon('pauldron rolled edge',[(s*.22,-.132,z),(s*.30,-.155,z-.005),(s*.39,-.12,z-.02)],.004,f.steel,'arm_'+side)
        f.ribbon('hanging tasset',[(s*.13,-.182,1.10),(s*.14,-.202,1.02),(s*.15,-.20,.91)],[.09,.10,.09],f.iron,'hips')
    for z in [1.13,1.46]:
        f.ribbon('cuirass engraved border',[(-.22*broad,-.125,z),(0,-.215,z-.015),(.22*broad,-.125,z)],.005,f.gold,'chest')
    for s in [-1,1]:
        for z in [1.20,1.32,1.43]:f.oval('small armor rivet',(s*.23*broad,-.126,z),(.006,.004,.006),f.gold,'chest',8,6)
    if orc:
        for s in [-1,1]:
            f.ribbon('battle damaged plate scratch',[(s*.13,-.21,1.43),(s*.07,-.218,1.36),(s*.04,-.213,1.31)],.002,f.steel,'chest')
        f.loft('orc angular helmet',[(0,.012,1.89,.127,.11),(0,.014,1.95,.118,.103),(0,.017,2.015,.08,.075),(0,.017,2.045,.018,.025)],f.iron,'head',sides=20)
        for s in [-1,1]:f.ribbon('helmet cheek guard',[(s*.112,-.025,1.92),(s*.121,-.065,1.84),(s*.10,-.085,1.78)],[.025,.027,.013],f.iron)

def animal_mask(f,kind):
    ceramic=make_mat(f.id+' carved animal mask',f.look['accent'],9,.87)
    f.loft('carved mask brow',[(0,-.046,1.79,.095,.079),(0,-.042,1.86,.115,.096),(0,-.025,1.92,.10,.083),(0,-.01,1.955,.061,.052)],ceramic,'head',sides=20)
    for s in [-1,1]:
        f.oval('mask eye recess',(s*.038,-.139,1.85),(.022,.008,.013),f.dark,'head',12,8)
        if kind in ['hare','wolf','boar']:
            end=2.17 if kind=='hare' else 2.045
            f.ribbon('animal mask pointed ear',[(s*.09,.005,1.92),(s*.13,.006,end-.04),(s*.12,.008,end)],[.035,.026,.001],ceramic)
        if kind in ['ram','bull']:
            points=[(s*.105,.025,1.91),(s*.17,.028,1.98),(s*.19,.01,2.07),(s*.15,-.015,2.10)] if kind=='ram' else [(s*.10,.01,1.94),(s*.17,.02,2.03),(s*.19,.03,2.13)]
            f.tube('curved horn',points,[.025,.023,.012,.001] if kind=='ram' else [.027,.017,.001],ceramic,'head',12)
    if kind in ['raven','owl']:
        f.tube('carved beak',[(0,-.13,1.83),(0,-.22,1.80),(0,-.23,1.77)],[.032,.023,.001],ceramic,'head',10)
    elif kind=='serpent':
        f.ribbon('serpentine mask crest',[(0,0,1.94),(0,.04,2.08),(0,.10,2.11)],[.045,.03,.001],f.gold)
    else:
        f.tube('carved animal muzzle',[(0,-.105,1.81),(0,-.18,1.79),(0,-.21,1.775)],[.054,.039,.022],ceramic,'head',14)
        if kind=='boar':
            for s in [-1,1]:f.tube('boar mask tusk',[(s*.042,-.18,1.78),(s*.067,-.185,1.81),(s*.06,-.17,1.84)],[.013,.009,.001],f.ivory,'head',8)
    fit_mask_depth(f)

def fit_mask_depth(f):
    if f.rig.get('mask_fitting_revision')==1:return 0
    parts=['carved mask brow','mask eye recess','animal mask pointed ear','curved horn','carved beak','serpentine mask crest','carved animal muzzle','boar mask tusk']
    meshes=[o for o in f.objects if any(part in o.name+' '+o.data.name for part in parts)]
    # The anatomical face is deeper than the legacy spherical head. Keep
    # carved masks in front of it, not intersecting the brow and nose.
    for obj in meshes:obj.location.y-=.05
    if meshes:f.rig['mask_fitting_revision']=1
    return len(meshes)

def hound(f):
    # Long rib cage, raised scapulae, tapered muzzle and bent hocks. All of
    # these are weighted to the existing quadruped's non-human action set.
    f.tube('muscular rib cage',[(0,.78,.89),(0,.58,.90),(0,.26,.89),(0,-.05,.95),(0,-.34,.98),(0,-.57,1.02),(0,-.75,1.13)],[.14,.25,.27,.32,.34,.25,.19],f.fur,'chest',24,lambda p:{'hips':clamp((p.y+.2)/.8),'chest':1-clamp((p.y+.2)/.8)})
    f.tube('shaped neck and skull',[(0,-.53,1.03),(0,-.72,1.19),(0,-.91,1.27),(0,-1.09,1.25),(0,-1.24,1.19),(0,-1.41,1.15)],[.24,.25,.235,.22,.155,.095],f.fur,'head',24,lambda p:{'neck':clamp((p.y+1.0)/.45),'head':1-clamp((p.y+1.0)/.45)})
    mouth=make_mat('creature dry mouth','#34212a',10,.94)
    f.tube('recessed mouth opening',[(0,-1.05,1.10),(0,-1.26,1.08),(0,-1.44,1.10)],[.135,.11,.06],mouth,'head',16)
    f.tube('sculpted lower jaw',[(0,-1.02,1.01),(0,-1.20,.98),(0,-1.39,1.04)],[.13,.11,.06],f.fur,'jaw',18)
    f.oval('wet dark nose',(0,-1.45,1.16),(.095,.04,.06),f.dark,'head',16,8)
    for s,side in [(-1,'L'),(1,'R')]:
        f.ribbon('pointed predator ear',[(s*.16,-.90,1.33),(s*.21,-.82,1.57),(s*.22,-.78,1.62)],[.075,.04,.001],f.fur)
        f.oval('inset predator eye',(s*.175,-1.11,1.30),(.033,.017,.019),make_mat('predator amber iris','#bc8c39',15,.7,.05,.0),'head',14,8)
        f.oval('slit pupil',(s*.175,-1.128,1.30),(.009,.004,.016),f.dark,'head',10,6)
        for j in range(7):
            y=-1.14-j*.035
            f.tube('interlocking fang',[(s*(.10-j*.006),y,1.12),(s*(.098-j*.006),y,1.04)],[.014,.001],f.ivory,'head',8)
        for prefix,y,parent in [('front',-.45,'chest'),('back',.52,'hips')]:
            x=s*.24
            f.tube('anatomical '+prefix+' upper leg '+side,[(x,y,.90),(x*1.05,y+.07,.68),(x,y+.07,.44)],[.145,.12,.075],f.fur,prefix+'_'+side,18)
            f.tube('tapered '+prefix+' hock '+side,[(x,y+.07,.44),(x,y+.04,.30),(x,y-.06,.09)],[.08,.062,.045],f.fur,prefix+'shin_'+side,18)
            for toe in [-1,0,1]:
                at=(x+toe*.045,y-.18,.075)
                f.oval('individual paw toe',at,(.039,.085,.043),f.fur,prefix+'paw_'+side,12,8)
                f.tube('curved claw',[(at[0],at[1]-.04,.085),(at[0],at[1]-.10,.055),(at[0],at[1]-.12,.04)],[.013,.008,.001],f.ivory,prefix+'paw_'+side,8)
    f.tube('weighted tapered tail',[(0,.65,.96),(0,.95,.93),(0,1.24,.82),(0,1.48,.66),(0,1.63,.69)],[.12,.11,.08,.045,.001],f.fur,'tail',18)
    # Characteristic additional mouths from the book remain recognizable.
    for y in [-.18,.18,.50]:
        f.oval('back mouth recessed',(0,y,1.22),(.13,.15,.018),mouth,'chest',16,8)
        for s in [-1,1]:
            for j in range(5):f.tube('back mouth ivory fang',[(s*.10,y-.09+j*.043,1.23),(s*.045,y-.09+j*.043,1.28)],[.011,.001],f.ivory,'chest',7)
    if f.id=='thorn_bound':
        for j in range(9):
            y=-.5+j*.15;f.tube('thorn grown dorsal ridge',[(0,y,1.25),(0,y+.07,1.48+.08*math.sin(j))],[.035,.001],f.leather,'chest',8)

def serpent(f):
    f.tube('long scaled sea monster',[(0,i*1.5,.25*math.sin(i*.28)) for i in range(47)],[2.1*(1-i/49)**.65 for i in range(47)],f.scale_mat,'coil0',32,lambda p:{'coil'+str(min(22,max(0,int(p.y/3)))):1})
    f.tube('armored cranial planes',[(0,1,0),(0,-1,0),(0,-3,0),(0,-5,-.3),(0,-7,-.6)],[2.1,2.5,2.3,1.6,.8],f.scale_mat,'coil0',32)
    mouth=make_mat('leviathan abyss mouth','#241d27',10,.98)
    f.tube('vast dark mouth',[(0,-3,-1.2),(0,-5,-1.4),(0,-7,-1.2)],[1.8,1.5,.7],mouth,'coil0',28)
    f.tube('sculpted leviathan mandible',[(0,-2,-1.8),(0,-4.5,-2),(0,-7,-1.6)],[1.9,1.5,.7],f.scale_mat,'jaw',28)
    for s in [-1,1]:
        f.oval('deep set leviathan eye',(s*1.92,-3.35,.8),(.42,.21,.32),make_mat('leviathan gold eye','#c5a14a',15,.6,0,False,.1),'coil0',24,16)
        f.oval('leviathan slit pupil',(s*1.94,-3.53,.8),(.10,.025,.26),f.dark,'coil0',16,8)
        for j in range(14):
            y=-2.8-j*.28;x=s*(1.8-j*.073)
            f.tube('upper leviathan fang',[(x,y,-.8),(x*.94,y-.1,-1.55),(x*.91,y-.08,-1.8)],[.16,.09,.001],f.ivory,'coil0',12)
            f.tube('lower leviathan fang',[(x,y,-1.95),(x*.94,y-.06,-1.38)],[.13,.001],f.ivory,'jaw',12)
        for j in range(4):
            f.ribbon('ancient cranial fin',[(s*(1.1+j*.22),-.3+j*.42,1.4),(s*(2.4+j*.3),.8+j*.5,2.3),(s*(3.2+j*.25),2.6+j*.5,.5)],[.28,.4,.01],f.scale_mat,'coil0')
        for i in range(3,40,4):
            y=i*1.5;r=2.1*(1-i/49)**.65
            f.ribbon('lateral swimming fin',[(s*r,y,.1),(s*(r+1.5),y+1.6,.2),(s*r,y+4,-.2)],[.3,.7,.01],f.scale_mat,'coil'+str(min(22,int(y/3))))
    for i in range(42):
        y=i*1.6;r=2.1*(1-i/46)**.65;f.tube('dorsal sea monster crest',[(0,y,r),(0,y+.65,r+1.1*(1-i/46)),(0,y+1,r+.2)],[.16,.08,.001],f.trim,'coil'+str(min(22,int(y/3))),10)

def bird(f):
    f.oval('sparrow anatomical body',(0,0,.14),(.09,.145,.09),f.fur,'body',24,16)
    f.oval('sparrow head',(0,-.12,.225),(.07,.072,.065),f.fur,'head',24,16)
    feathers=make_mat('sparrow layered plumage',f.look['accent'],13,.96)
    for side,s in [('L',-1),('R',1)]:
        for j in range(13):
            x=s*(.065+j*.008);y=-.03+j*.013
            f.ribbon('overlapping flight feather',[(x,y,.18),(x+s*.045,y+.085,.14),(x+s*.025,y+.145,.10)],[.018,.016,.001],feathers,'wing_'+side)
        f.oval('small bird eye',(s*.051,-.163,.24),(.011,.008,.011),f.dark,'head',16,8)
        for j in [-1,0,1]:f.tube('articulated sparrow toe',[(s*.032,0,.075),(s*.032+j*.012,-.03,.015),(s*.032+j*.022,-.065,.012)],[.006,.004,.001],f.gold,'root',7)
    for j in range(7):f.ribbon('individual tail feather',[(j*.014-.042,.09,.14),(j*.02-.06,.23,.105),(j*.018-.054,.28,.09)],[.012,.017,.001],feathers,'tail')
    f.tube('tapered sparrow beak',[(0,-.18,.223),(0,-.25,.218)],[.022,.001],f.gold,'head',12)

def instrument(f):
    # Three independently animated engraved rings and an inlaid resonator.
    crimson=make_mat('Lothen polished crimson resonator','#7c263f',5,.4,.5,False,.12)
    f.loft('Lothen sculpted resonator',[(0,0,.08,.04,.04),(0,0,.12,.13,.13),(0,0,.23,.16,.16),(0,0,.35,.08,.08),(0,0,.41,.025,.025)],crimson,'root',sides=40)
    for j in range(3):
        points=[]
        for i in range(65):
            a=i*math.tau/64;p=Vector((math.cos(a)*(.22+j*.035),math.sin(a)*(.22+j*.035),.25));p=Matrix.Rotation(j*.9,4,'X')@(p-Vector((0,0,.25)))+Vector((0,0,.25));points.append(p)
        f.tube('Lothen engraved orbital ring',points,.009,f.gold,'ring'+str(j),8)
        for i in range(12):
            a=i*math.tau/12;f.ribbon('Lothen filigree leaf',[(math.cos(a)*.13,math.sin(a)*.13,.22),(math.cos(a+.15)*.20,math.sin(a+.15)*.20,.28),(math.cos(a+.25)*.13,math.sin(a+.25)*.13,.34)],[.006,.012,.001],f.gold,'ring'+str(j))
    for s in [-1,1]:f.tube('Lothen lyre arch',[(s*.12,0,.15),(s*.18,0,.36),(s*.14,0,.5),(0,0,.54)],[.012,.014,.01,.006],f.gold,'root',10)
    for i in range(9):f.tube('Lothen silver string',[(i*.023-.092,-.015,.15),(i*.023-.092,-.015,.46)],.0015,f.steel,'root',5)

def review(figures):
    for c in bpy.data.collections:c.hide_viewport=False
    for o in bpy.data.objects:o.hide_render=True
    names=[f.id for f in figures];cols=min(4,len(figures))
    for i,f in enumerate(figures):
        f.rig.location=((i%cols-(cols-1)/2)*1.45,i//cols*2.7,0);f.rig.hide_render=False
        for o in f.objects:o.hide_render=False
        if f.rig.animation_data:f.rig.animation_data.action=None
        for p in f.rig.pose.bones:p.rotation_quaternion=(1,0,0,0);p.location=(0,0,0)
    bpy.ops.object.camera_add(location=(3,-13,6));cam=bpy.context.object;cam.rotation_euler=(Vector((0,1.2,1))-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.type='ORTHO';cam.data.ortho_scale=7.1;bpy.context.scene.camera=cam
    for at,power,size in [((1,-4,7),1000,5),((-5,-1,4),800,4),((1,6,6),1500,4)]:
        bpy.ops.object.light_add(type='AREA',location=at);light=bpy.context.object;light.data.energy=power;light.data.size=size;light.rotation_euler=(Vector((0,0,1.3))-light.location).to_track_quat('-Z','Y').to_euler()
    scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=20;scene.world.color=(.10,.12,.15);scene.view_settings.view_transform='AgX'
    scene.render.resolution_x=1500;scene.render.resolution_y=1050;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG'
    scene.render.filepath=str(ART/'retro-cast-review.png');bpy.ops.render.render(write_still=True)
    # A real closeup exposes anatomy/hair faults a distant roster can conceal.
    for o in bpy.data.objects:
        if o.type=='MESH':o.hide_render=True
    selected=figures[:4]
    for i,f in enumerate(selected):
        f.rig.location=((i-1.5)*.43,0,0)
        for o in f.objects:o.hide_render=any(g.name=='weapon' for g in o.vertex_groups) and len(o.vertex_groups)==1
    cam.location=(.08,-6,1.85);cam.rotation_euler=(Vector((0,0,1.78))-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.ortho_scale=1.84
    scene.render.resolution_x=1600;scene.render.resolution_y=650;scene.render.filepath=str(ART/'retro-face-review.png');bpy.ops.render.render(write_still=True)

def build():
    print('BUILD START',flush=True)
    # Rebuild from source, preserving the baked actions as data blocks. The
    # review does not overwrite the only editable library.
    if not REVIEW:bpy.ops.wm.open_mainfile(filepath=str(ART/'banner-character-library.blend'))
    # Resolve the complete deletion set before unlinking rigs: deleting a
    # parent first must not cause its children to escape a partial rebuild.
    remove=[]
    for obj in list(bpy.data.objects):
        rig=obj if obj.type=='ARMATURE' else obj.parent
        if ONLY and not REVIEW and (not rig or rig.get('character_id') not in ONLY):continue
        if obj.type in ['MESH','ARMATURE','CAMERA','LIGHT']:remove.append(obj)
    for obj in remove:bpy.data.objects.remove(obj,do_unlink=True)
    for c in list(bpy.data.collections):
        if ONLY and not REVIEW and c.name not in [n+' character' for n in ONLY]:continue
        if c.name!='Collection':bpy.data.collections.remove(c)
    # Loading the old file invalidates the image pointer/material setup.
    global ATLAS
    ATLAS=prepare_atlas()
    manifest=json.loads((OUT/'manifest.json').read_text());legacy.manifest=manifest
    manifest['texture']='character-materials.png';manifest['generator']='Blender 4.5 LTS / grounded retro cast, CC0 anatomical base, original tailored designs';manifest['artRevision']='grounded-retro-1'
    figures=[];names=ONLY or (['christian','wayward','natalie','bard','orc_grunt','gray_hound','ash_witch','masked_eight_hare'] if REVIEW else list(manifest['characters']))
    for ident in names:
        print('FIGURE START',ident,flush=True)
        entry=manifest['characters'][ident];kind=entry['rig'];look=legacy.looks[ident]
        collection=bpy.data.collections.new(ident+' character');bpy.context.scene.collection.children.link(collection);bpy.context.view_layer.active_layer_collection=bpy.context.view_layer.layer_collection.children[collection.name]
        f=Figure(ident,look,kind)
        print('FIGURE RIG',ident,flush=True)
        if kind=='humanoid':humanoid(f)
        elif kind=='hound':hound(f)
        elif kind=='serpent':serpent(f)
        elif kind=='bird':bird(f)
        else:instrument(f)
        f.rig['character_id']=ident;f.rig['runtime_clips']=entry['clips'];f.rig['art_revision']='grounded-retro-1'
        if not REVIEW:legacy.export_mesh(f,entry['clips'].split('-',1)[1],entry['height'])
        figures.append(f);print('REBUILT',ident,flush=True)
        if not REVIEW:collection.hide_viewport=True
    if REVIEW:review(figures);return
    for ident,entry in ([] if ONLY else list(manifest['attachments'].items())):
        collection=bpy.data.collections.new(ident+' attachment');bpy.context.scene.collection.children.link(collection);bpy.context.view_layer.active_layer_collection=bpy.context.view_layer.layer_collection.children[collection.name]
        f=Figure(ident,dict(legacy.looks['christian'],weapon=ident.replace('weapon_','')),'humanoid');f.weapon(f.look['weapon']);legacy.export_mesh(f,'sword',entry['height']);manifest['attachments'][ident]=manifest['characters'].pop(ident)
        f.rig['character_id']=ident;f.rig['runtime_clips']='humanoid-sword';figures.append(f)
        collection.hide_viewport=True
    (OUT/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
    sources=[{'path':str(p.relative_to(ROOT)).replace('\\','/'),'sha256':hashlib.sha256(p.read_bytes()).hexdigest()} for p in sorted(SOURCE.rglob('*')) if p.is_file()]
    models=json.loads((OUT/'art-manifest.json').read_text())['models'] if ONLY else {}
    models.update({f.id:{'rig':f.kind,'objects':len(f.objects),'triangles':sum(len(o.data.loop_triangles) for o in f.objects),'costume':f.rig.get('costume_class','creature')} for f in figures})
    report={'revision':'grounded-retro-1','characters':len(manifest['characters']),'attachments':len(manifest['attachments']),'textureSize':[4096,4096],'sources':sources,'generatedMaterial':{'path':'art/characters/retro-material-atlas.png','sha256':hashlib.sha256((ART/'retro-material-atlas.png').read_bytes()).hexdigest(),'specification':'art/characters/material-texture-prompt.md','mode':'built-in image_gen'},'models':models}
    (OUT/'art-manifest.json').write_text(json.dumps(report,indent=2)+'\n')
    shutil.copy2(SOURCE/'LICENSE.ASSETS.md',OUT/'MAKEHUMAN-CC0.md')
    for i,f in enumerate(figures):
        i=(list(manifest['characters'])+list(manifest['attachments'])).index(f.id)
        f.rig.location=(i%10*3.6,i//10*3.5,0) if f.kind!='serpent' else (50,0,0);f.rig.hide_render=True
        idle=bpy.data.actions.get(f.rig['runtime_clips']+' / idle')
        if idle:f.rig.animation_data_create();f.rig.animation_data.action=idle
        for c in f.rig.users_collection:c.hide_viewport=True
    bpy.context.preferences.filepaths.save_version=0;bpy.context.scene.frame_set(1)
    # Orphan old primitive geometry/materials must not bloat the single source.
    bpy.ops.outliner.orphans_purge(do_local_ids=True,do_linked_ids=True,do_recursive=True)
    ATLAS.pack();bpy.ops.wm.save_as_mainfile(filepath=str(ART/'banner-character-library.blend'))
    print('REBUILT',('SELECTED '+str(len(figures))) if ONLY else 'ALL '+str(len(manifest['characters']))+' characters and '+str(len(manifest['attachments']))+' attachments','; existing clip files unchanged',flush=True)

if __name__=='__main__':build()
