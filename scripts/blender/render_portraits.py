"""HUD and hero-selection portraits rendered from the exact gameplay models."""
import bpy
from pathlib import Path
from mathutils import Vector
root=Path(__file__).resolve().parents[2]
bpy.ops.wm.open_mainfile(filepath=str(root/'art/characters/banner-character-library.blend'))
for c in bpy.data.collections:c.hide_viewport=False
for o in bpy.data.objects:o.hide_render=True
bpy.ops.object.camera_add(location=(1.1,-5,2.25));camera=bpy.context.object
camera.rotation_euler=(Vector((0,-.04,1.59))-camera.location).to_track_quat('-Z','Y').to_euler()
camera.data.type='ORTHO';camera.data.ortho_scale=1.12;bpy.context.scene.camera=camera
for at,power,size in [((1,-3,4),330,4),((-3,-1,2),180,3),((0,3,4),500,3)]:
    bpy.ops.object.light_add(type='AREA',location=at);lamp=bpy.context.object;lamp.data.energy=power;lamp.data.size=size;lamp.rotation_euler=(Vector((0,0,1.5))-lamp.location).to_track_quat('-Z','Y').to_euler()
scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=20
scene.render.resolution_x=320;scene.render.resolution_y=320;scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGBA';scene.render.film_transparent=True
scene.world.color=(.08,.09,.12);scene.view_settings.view_transform='AgX'
out=root/'assets/models/portraits';out.mkdir(exist_ok=True)
for id in ['christian','wayward','natalie','edmund','bard','aseel','kayfa','stone','amara','walter']:
    rig=next(o for o in bpy.data.objects if o.type=='ARMATURE' and o.get('character_id')==id)
    rig.location=(0,0,0);rig.hide_render=False
    if rig.animation_data:rig.animation_data.action=None
    for p in rig.pose.bones:p.rotation_quaternion=(1,0,0,0);p.location=(0,0,0)
    for o in rig.children:o.hide_render=False
    scene.render.filepath=str(out/(id+'.png'));bpy.ops.render.render(write_still=True)
    for o in rig.children:o.hide_render=True
    rig.hide_render=True
