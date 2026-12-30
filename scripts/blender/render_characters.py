"""Inspect the actual editable Blender library, not concept art."""
import bpy, math, json
from pathlib import Path
from mathutils import Vector
root=Path(__file__).resolve().parents[2]
bpy.ops.wm.open_mainfile(filepath=str(root/'art/characters/banner-character-library.blend'))
names=['christian','wayward','bard','natalie','edmund','orc_grunt','orc_brute','masked_eight_hare','gray_hound']
manifest=json.loads((root/'assets/models/manifest.json').read_text());roster=manifest['characters']
rigs={o.get('character_id'):o for o in bpy.data.objects if o.type=='ARMATURE' and o.get('character_id')}
assert set(rigs)==set(roster)|set(manifest['attachments']), 'Editable source roster differs from game'
actions=0
for key,file in manifest['clips'].items():
    for clip in json.loads((root/'assets/models'/file).read_text())['clips']:
        action=bpy.data.actions.get(key+' / '+clip)
        assert action and action.use_fake_user, 'Missing retained editable action: '+key+' / '+clip
        actions+=1
atlas=bpy.data.images.get('Banner shared original material atlas')
assert atlas and atlas.packed_file and tuple(atlas.size)==(4096,4096), 'Editable source lost its packed texture'
print('SOURCE AUDIT:',len(rigs),'rigs,',actions,'retained editable actions, packed 4096-square texture',flush=True)
for c in bpy.data.collections:
    c.hide_viewport=False
for obj in bpy.data.objects:
    rig=obj if obj.type=='ARMATURE' else obj.parent
    obj.hide_render=not rig or rig.get('character_id') not in names
for i,id in enumerate(names):
    rig=next(o for o in bpy.data.objects if o.type=='ARMATURE' and o.get('character_id')==id)
    rig.hide_render=False;rig.location=((i%5-2)*2.1,(i//5)*3.7,0)
    scale=roster[id]['height']/(1.62 if id=='gray_hound' else 1.963);rig.scale=(scale,scale,scale)
    if rig.animation_data:rig.animation_data.action=None
    for p in rig.pose.bones:p.rotation_quaternion=(1,0,0,0);p.location=(0,0,0)
bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.035))
ground=bpy.context.object;ground.name='Preview ground'
mat=bpy.data.materials.new('Preview slate');mat.diffuse_color=(.055,.065,.08,1);ground.data.materials.append(mat)
bpy.ops.object.camera_add(location=(7,-16,11));camera=bpy.context.object
camera.rotation_euler=(Vector((0,1.7,1))-camera.location).to_track_quat('-Z','Y').to_euler();camera.data.type='ORTHO';camera.data.ortho_scale=13.5;bpy.context.scene.camera=camera
for at,power,size in [((1,-5,9),2400,8),((-7,-1,5),1700,7),((2,8,8),3200,6)]:
    bpy.ops.object.light_add(type='AREA',location=at);lamp=bpy.context.object;lamp.data.energy=power;lamp.data.shape='DISK';lamp.data.size=size;lamp.rotation_euler=(Vector((0,1.5,1))-lamp.location).to_track_quat('-Z','Y').to_euler()
scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=24
scene.world.color=(.18,.2,.24)
scene.render.resolution_x=1600;scene.render.resolution_y=1050;scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG';scene.render.filepath=str(root/'art/characters/roster-preview.png')
scene.view_settings.view_transform='AgX'
bpy.ops.render.render(write_still=True)
