"""Incremental mask fitting using the exact generator's shared fitting pass."""
import bpy,json,sys
from pathlib import Path
from types import SimpleNamespace
sys.path.insert(0,str(Path(__file__).resolve().parent))
import rebuild_retro as author
bpy.ops.wm.open_mainfile(filepath=str(author.ART/'banner-character-library.blend'))
manifest=json.loads((author.OUT/'manifest.json').read_text());author.legacy.manifest=manifest;count=0
for collection in bpy.data.collections:collection.hide_viewport=True
for ident,entry in list(manifest['characters'].items()):
    if entry['rig']!='humanoid':continue
    rig=next(o for o in bpy.data.objects if o.type=='ARMATURE' and o.get('character_id')==ident)
    figure=SimpleNamespace(id=ident,rig=rig,kind='humanoid',look={'weapon':entry['weapon']},objects=[o for o in rig.children if o.type=='MESH'],textured=True)
    if not author.fit_mask_depth(figure):continue
    collection=rig.users_collection[0];collection.hide_viewport=False
    location=rig.location.copy();rig.location=(0,0,0);action=rig.animation_data.action if rig.animation_data else None
    if rig.animation_data:rig.animation_data.action=None
    bpy.context.view_layer.update();author.legacy.export_mesh(figure,entry['clips'].split('-',1)[1],entry['height'])
    rig.location=location
    if action:rig.animation_data.action=action
    collection.hide_viewport=True;count+=1
(author.OUT/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
bpy.context.preferences.filepaths.save_version=0;bpy.ops.wm.save_as_mainfile(filepath=str(author.ART/'banner-character-library.blend'))
print('Fitted',count,'carved masks in front of anatomical faces; other geometry/actions/textures unchanged',flush=True)
