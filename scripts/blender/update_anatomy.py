"""Refresh exposed anatomical skin only; retain costumes, rigs and actions.

Useful for fitting refinements without rebuilding the complete character.
Export with export_retro.py afterward.
"""
import bpy,json,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
import rebuild_retro as author
bpy.ops.wm.open_mainfile(filepath=str(author.ART/'banner-character-library.blend'))
author.ATLAS=bpy.data.images.get('Banner shared original material atlas')
assert author.ATLAS and author.ATLAS.packed_file
manifest=json.loads((author.OUT/'manifest.json').read_text());count=0
for collection in bpy.data.collections:collection.hide_viewport=True
for ident,entry in manifest['characters'].items():
    if entry['rig']!='humanoid':continue
    rig=next(o for o in bpy.data.objects if o.type=='ARMATURE' and o.get('character_id')==ident)
    collection=rig.users_collection[0];collection.hide_viewport=False
    bpy.context.view_layer.active_layer_collection=bpy.context.view_layer.layer_collection.children[collection.name]
    location=rig.location.copy();rig.location=(0,0,0)
    action=rig.animation_data.action if rig.animation_data else None
    if rig.animation_data:rig.animation_data.action=None
    bpy.context.view_layer.update()
    old=next(o for o in rig.children if o.type=='MESH' and o.data.name.startswith('anatomical face neck and hands'))
    figure=author.Figure.__new__(author.Figure);figure.id=ident;figure.look=author.legacy.looks[ident];figure.kind='humanoid';figure.rig=rig;figure.objects=[];figure.skin=old.data.materials[0]
    bpy.data.objects.remove(old,do_unlink=True)
    vs=author.morph(ident);fit=author.fitted(vs,ident,figure.look['kind']=='orc')
    author.anatomical_skin(figure,vs,[fit(v) for v in vs])
    rig.location=location
    if action:rig.animation_data.action=action
    collection.hide_viewport=True;count+=1;print('REFITTED SKIN',ident,flush=True)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.outliner.orphans_purge(do_local_ids=True,do_linked_ids=True,do_recursive=True)
bpy.ops.wm.save_as_mainfile(filepath=str(author.ART/'banner-character-library.blend'))
print('Refitted exposed skin on',count,'humanoids; existing costumes/rigs/actions retained',flush=True)
