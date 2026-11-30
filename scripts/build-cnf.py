import csv, json, pathlib, sys, urllib.request, tempfile, zipfile, io
URL = "https://open.canada.ca/data/dataset/1b6139bd-ed7e-4043-bc28-ff00e10f3109/resource/019f2a90-e3a9-489d-b6e1-f74f4ba1d006/download/cnf_fcen_all-files-data_2026.zip"
CODES = {203,204,205,208,269,291,307,601,606}
def build(source, output):
    files={p.name.lower():p for p in source.rglob("*.csv")}
    def rows(name):
        with files[name.lower()+".csv"].open(encoding="utf-8-sig",newline="") as f:
            yield from csv.DictReader(f)
    food={int(r["Food_Code"]):{"food_code":int(r["Food_Code"]),"food_description":r["Food_Description_EN"],"alternate_description":r["Alternate_Description_EN"],"nutrients":{},"measures":[]} for r in rows("Food_Name")}
    names={r["Measure_Code"]:r["Measure_Description_and_Unit_EN"] for r in rows("Measure_Name")}
    for r in rows("Nutrient_Amount"):
        code=int(r["Nutrient_Code"])
        if code in CODES and r["Nutrient_Amount"].strip():
            food[int(r["Food_Code"])]["nutrients"][code]=float(r["Nutrient_Amount"])
    for r in rows("Measure_Weight_Conversion"):
        if r["Measure_Type_Code"]=="6" and r["Measure_Code"] in names and r["Measure_Weight_Conversion"].strip() and float(r["Measure_Weight_Conversion"])>0:
            food[int(r["Food_Code"])]["measures"].append([names.get(r["Measure_Code"], ""),float(r["Measure_Weight_Conversion"])])
    assert len(food)==5993 and sum(208 in x["nutrients"] for x in food.values())>5500
    assert any(abs(g-257.819)<0.00001 for _,g in food[1700]["measures"])
    output.mkdir(parents=True,exist_ok=True)
    def dump(name,value):
        (output/name).write_text(json.dumps(value,ensure_ascii=False,separators=(",",":")),encoding="utf-8")
    for i in range(16):
        dump(f"part-{i:02}.json",[v for k,v in sorted(food.items()) if k%16==i])
    print(f"Validated {len(food)} food profiles; Health Canada Canadian Nutrient File 2026")
if __name__=="__main__":
    if len(sys.argv)>1:
        build(pathlib.Path(sys.argv[1]),pathlib.Path("data/cnf2026"))
    else:
        with tempfile.TemporaryDirectory() as tmp:
            source=pathlib.Path(tmp)
            with urllib.request.urlopen(URL,timeout=90) as response:
                archive=zipfile.ZipFile(io.BytesIO(response.read(40_000_000)))
            for name in archive.namelist():
                if name.lower().endswith(".csv"):
                    (source/pathlib.Path(name).name).write_bytes(archive.read(name))
            build(source,pathlib.Path("data/cnf2026"))
