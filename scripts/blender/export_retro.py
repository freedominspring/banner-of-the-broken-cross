"""Export the exact editable library without rebuilding any geometry/actions."""
import bpy, json, sys
from pathlib import Path
from types import SimpleNamespace
sys.path.insert(0,str(Path(__file__).resolve().parent))
import build_characters as author
ROOT,ART,OUT=author.ROOT,author.ART,author.OUT
bpy.ops.wm.open_mainfile(filepath=str(ART/'banner-character-library.blend'))
manifest=json.loads((OUT/'manifest.json').read_text());author.manifest=manifest
report=json.loads((OUT/'art-manifest.json').read_text())
for collection in bpy.data.collections:collection.hide_viewport=True
for ident,entry in list({**manifest['characters'],**manifest['attachments']}.items()):
    rig=next(o for o in bpy.data.objects if o.type=='ARMATURE' and o.get('character_id')==ident)
    for collection in rig.users_collection:collection.hide_viewport=False
    location=rig.location.copy();rig.location=(0,0,0);bpy.context.view_layer.update()
    if rig.animation_data:rig.animation_data.action=None
    figure=SimpleNamespace(id=ident,rig=rig,kind=entry['rig'],look={'weapon':entry['weapon']},objects=[o for o in rig.children if o.type=='MESH'],textured=True)
    author.export_mesh(figure,entry['clips'].split('-',1)[1],entry['height'])
    report['models'][ident]['triangles']=sum(len(o.data.loop_triangles) for o in figure.objects)
    if ident in manifest['attachments']:manifest['attachments'][ident]=manifest['characters'].pop(ident)
    rig.location=location
    idle=bpy.data.actions.get(entry['clips']+' / idle')
    if not idle:raise RuntimeError('Editable source lost its baked action: '+entry['clips'])
    rig.animation_data_create();rig.animation_data.action=idle
    for collection in rig.users_collection:collection.hide_viewport=True
(OUT/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
(OUT/'art-manifest.json').write_text(json.dumps(report,indent=2)+'\n')
bpy.context.preferences.filepaths.save_version=0;bpy.ops.wm.save_as_mainfile(filepath=str(ART/'banner-character-library.blend'))
print('Exported',len(manifest['characters']),'characters and',len(manifest['attachments']),'attachments from the existing source; geometry/actions unchanged',flush=True)
