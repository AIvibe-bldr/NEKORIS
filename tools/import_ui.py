"""Run via Unreal Editor's Execute Python Script."""
from pathlib import Path
import unreal

root = Path(__file__).resolve().parents[1] / "assets"
for name in ("mascot", "room"):
    destination = "/Game/NEKORIS/UI"
    if unreal.EditorAssetLibrary.does_asset_exist(destination + "/" + name):
        unreal.log_warning("Skipping existing texture " + name)
        continue
    task = unreal.AssetImportTask()
    task.filename = str(root / (name + ".png"))
    task.destination_path = destination
    task.automated = True
    task.save = False
    unreal.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])
    if not task.imported_object_paths:
        raise RuntimeError(name)
    for path in task.imported_object_paths:
        texture = unreal.EditorAssetLibrary.load_asset(path)
        texture.set_editor_property("compression_settings", unreal.TextureCompressionSettings.TC_EDITOR_ICON)
        texture.set_editor_property("lod_group", unreal.TextureGroup.TEXTUREGROUP_UI)
        unreal.EditorAssetLibrary.save_loaded_asset(texture)
