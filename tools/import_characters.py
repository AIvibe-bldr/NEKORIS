"""Import NEKORIS GLBs in Unreal Editor with the Interchange glTF importer enabled."""
from pathlib import Path
import unreal

models = Path(__file__).resolve().parents[1] / "assets" / "glb"
library = unreal.EditorAssetLibrary
tools = unreal.AssetToolsHelpers.get_asset_tools()

for name in ("people", "dog", "street_rat"):
    source = models / (name + ".glb")
    if not source.is_file():
        raise FileNotFoundError(source)
    destination = "/Game/NEKORIS/Characters/" + name
    if library.does_directory_exist(destination) and library.list_assets(destination):
        unreal.log_warning("Already populated, skipping " + destination)
        continue
    task = unreal.AssetImportTask()
    task.filename = str(source)
    task.destination_path = destination
    task.automated = True
    task.replace_existing = False
    task.save = True
    tools.import_asset_tasks([task])
    if not task.imported_object_paths:
        raise RuntimeError("Check the Interchange glTF import log for " + name)
    unreal.log("Imported " + name + " to " + destination)
