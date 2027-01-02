#!/usr/bin/env python3
"""
ตัวคำนวณแยก Renal Dose Calculator เขียนจากสเปก ../../01-สเปกกติกาคำนวณ.md อย่างเดียว ไม่ได้ดูโค้ดหน้าเว็บ
คิดด้วย Decimal ความละเอียด 60 หลัก (หน้าเว็บคิดด้วยทศนิยมของเครื่อง) ปัดครึ่งขึ้นแบบตรงตัว
จัดแถวด้วยวิธีต่างจากหน้าเว็บ: หาแถวที่ค่าอยู่ แล้วถ้าไม่มี หาแถวบนที่ขอบล่างใกล้ที่สุดกับแถวล่างที่ขอบบนใกล้ที่สุด

ผลออกในรูปเดียวกับ summarize() ใน run-engine.mjs เพื่อให้ fuzz.py เทียบได้
"""
from decimal import Decimal as D, getcontext, ROUND_HALF_UP, ROUND_FLOOR

getcontext().prec = 60
INTERVALS = (4, 6, 8, 12, 24, 48)
FIVE = 4.8  # 5 ครั้งต่อวัน (acyclovir กิน) เก็บเป็นช่วงห่าง 24/5 ชม.
INTERVALS_PO = (FIVE,) + INTERVALS
# acyclovir กิน ฉลากสหรัฐ Table 3 ขนาดปกติ -> {แถว: (mg, ช่วงห่าง)}
ACY_PO = {
    (200, FIVE): {"R1": (200, FIVE), "R2": (200, 12)},
    (400, 12): {"R1": (400, 12), "R2": (200, 12)},
    (800, FIVE): {"R1": (800, FIVE), "R2": (800, 8), "R3": (800, 12)},
}

# แถวค่าไตตามสเปกข้อ 6 (ป้าย, ขอบล่าง, รวมขอบล่าง, ขอบบน, รวมขอบบน) None = ไม่มีขอบ
BANDS = {
    "cefazolin": [("R1", 55, True, None, True), ("R2", 35, True, 54, True), ("R3", 11, True, 34, True), ("R4", None, True, 10, True)],
    "ceftazidime": [("R0", 50, False, None, True), ("R1", 31, True, 50, True), ("R2", 16, True, 30, True), ("R3", 6, True, 15, True), ("R4", None, True, 5, False)],
    "acyclovir": [("R1", 50, False, None, True), ("R2", 25, True, 50, True), ("R3", 10, True, 25, True), ("R4", 0, True, 10, True)],
    "amoxclav": [("R1", 30, False, None, True), ("R2", 10, True, 30, True), ("R3", None, True, 10, False)],
    "acyclovir_po_200": [("R1", 10, False, None, True), ("R2", 0, True, 10, True)],
    "acyclovir_po_400": [("R1", 10, False, None, True), ("R2", 0, True, 10, True)],
    "acyclovir_po_800": [("R1", 25, False, None, True), ("R2", 10, True, 25, True), ("R3", 0, True, 10, True)],
    "meropenem": [("R1", 50, False, None, True), ("R2", 26, True, 50, True), ("R3", 10, True, 25, True), ("R4", None, True, 10, False)],
    "piptazo": [("R1", 40, False, None, True), ("R2", 20, True, 40, True), ("R3", None, True, 20, False)],
}
# piperacillin-tazobactam สเปก 6.5.2 แยกเป็นตารางของแต่ละประเทศ แล้วใช้หลักเลือกทางแนะนำ (หน้าเว็บเก็บเป็นตารางเดียวต่อขนาดปกติ)
PT_US = {"other": {"R2": ("2.25", 6), "R3": ("2.25", 8), "HD": ("2.25", 12), "PD": ("2.25", 12)},
         "noso": {"R2": ("3.375", 6), "R3": ("2.25", 6), "HD": ("2.25", 8), "PD": ("2.25", 8)}}
PT_UK = {"R2": ("4.5", 8), "R3": ("4.5", 12), "HD": ("4.5", 12)}


def dec(x):
    return D(str(x))


def half_up(x, places=1):
    q = D(1).scaleb(-places)
    return x.quantize(q, rounding=ROUND_HALF_UP)


def round_step(x, step):
    return (x / step).quantize(D(1), rounding=ROUND_HALF_UP) * step


def num_out(x):
    """แปลงเป็นตัวเลขของ JSON แบบเดียวกับ JavaScript (จำนวนเต็มไม่มี .0)"""
    if x is None:
        return None
    f = float(x)
    return int(f) if f == int(f) else f


def inside(x, b):
    _, lo, lo_in, hi, hi_in = b
    if lo is not None and (x < lo or (x == lo and not lo_in)):
        return False
    if hi is not None and (x > hi or (x == hi and not hi_in)):
        return False
    return True


def bands_of(x, drug):
    bands = BANDS[drug]
    hit = [b for b in bands if inside(x, b)]
    if len(hit) == 1:
        return "one", [hit[0][0]]
    if len(hit) == 2:
        hit.sort(key=lambda b: -(b[1] if b[1] is not None else -1))
        return "overlap", [hit[0][0], hit[1][0]]
    # ตกช่องว่าง: แถวบน = แถวที่ค่าต่ำกว่าขอบล่าง เลือกขอบล่างต่ำสุด แถวล่าง = แถวที่ค่าสูงกว่าขอบบน เลือกขอบบนสูงสุด
    up = [b for b in bands if b[1] is not None and (x < b[1] or (x == b[1] and not b[2]))]
    dn = [b for b in bands if b[3] is not None and (x > b[3] or (x == b[3] and not b[4]))]
    upper = min(up, key=lambda b: b[1])
    lower = max(dn, key=lambda b: b[3])
    return "gap", [upper[0], lower[0]]


def kidney(p):
    dial = p.get("dial") or "none"
    sex, age, w, h, scr = p.get("sex"), p.get("age"), p.get("weight"), p.get("height"), p.get("scr")
    def ok_num(v):
        return isinstance(v, (int, float)) and v == v
    errs = False
    if sex not in ("M", "F"):
        errs = True
    if not ok_num(age):
        errs = True
    elif float(age) == int(age) and 0 <= age < 18:
        return {"ok": False, "unsupported": True}
    elif float(age) != int(age) or age > 110:
        errs = True
    if not ok_num(w) or w < 20 or w > 250:
        errs = True
    if not ok_num(h) or h < 120 or h > 220:
        errs = True
    if dial == "none" and (not ok_num(scr) or scr < 0.2 or scr > 20):
        errs = True
    if errs:
        return {"ok": False, "unsupported": False}
    W, H = dec(w), dec(h)
    ibw = (D(50) if sex == "M" else D("45.5")) + D("2.3") * (H / D("2.54") - 60)
    adj = ibw + D("0.4") * (W - ibw)
    bmi = half_up(W / (H / 100) ** 2)  # แบ่งกลุ่มด้วย BMI ที่แสดงบนจอ ทศนิยม 1 ตำแหน่ง (สเปก 4.2)
    weights = {"TBW": W, "IBW": ibw, "AdjBW": adj}
    ways = ["TBW"] if bmi < D("18.5") else ["AdjBW"] if bmi >= 25 else ["IBW"]
    # BMI ปกติแต่น้ำหนักจริงบนจอน้อยกว่า IBW บนจอ มี 2 ทาง ทางแรกคือทางแนะนำ (สเปก 4.2) ฟอกไตไม่คิด CrCl จึงไม่มีให้เลือก
    if ways == ["IBW"] and dial == "none" and half_up(W) - half_up(ibw) < 0:
        ways = ["TBW", "IBW"]
    key = p.get("cwPick") if p.get("cwPick") in ways else ways[0]
    cw = weights[key]
    k = {"ok": True, "dial": dial, "w": W, "ibw": ibw, "adj": adj, "bmi": bmi, "obese": bmi >= 30, "key": key, "light": len(ways) == 2}
    if dial != "none":
        k.update(crcl=None, crclNorm=None)
        return k
    raw = (140 - int(age)) * cw / (72 * dec(scr)) * (D("0.85") if sex == "F" else 1)
    bsa = (H * W / 3600).sqrt()
    k.update(crcl=half_up(raw), crclNorm=half_up(raw * D("1.73") / bsa))
    return k


def pick(sel, key, values, rec):
    v = (sel or {}).get(key)
    return v if v in values else rec


def drug(item, k):
    """คืน dict แบบ summarize()"""
    u, o = item.get("usual") or {}, item.get("ordered") or {}
    ud, uq, od, oq = u.get("d"), u.get("q"), o.get("d"), o.get("q")
    def pos(v):
        return isinstance(v, (int, float)) and v == v and v > 0
    ivs = INTERVALS_PO if item["drug"] == "acyclovir_po" else INTERVALS
    if not (pos(ud) and uq in ivs and pos(od) and oq in ivs):
        return {"ok": False}
    if item["drug"] == "piptazo":  # กรอกเป็นกรัม ตั้งแต่ 10 g ต่อครั้งให้ตรวจหน่วย
        if od >= 10:
            return {"ok": False}
    elif od < 50 or (item["drug"] != "acyclovir" and ud < 50):  # กรอกเป็น mg น้อยกว่า 50 ให้ตรวจหน่วย (ขนาดปกติของ acyclovir ฉีดเป็น mg/kg)
        return {"ok": False}
    ud, od = dec(ud), dec(od)
    sel = item.get("sel") or {}
    dial = k["dial"]
    choices, flags, cautions = [], [], 0
    reg = None  # dict dose q load hd add (ขนาดที่เพิ่มหลังฟอก ถ้าไม่เท่าขนาดเดิม)
    nodata = False
    name = item["drug"]

    def R(dose, q, load=None, hd=None, add=None):
        return {"dose": dose, "q": q, "load": load, "hd": hd, "add": add}

    def path_choice(rec, other):
        v = pick(sel, "path", (rec, other), rec)
        choices.append(["path", v, [rec, other]])
        return v

    def row_choice(x, drugkey):
        kind, rows = bands_of(x, drugkey)
        if kind == "one":
            return rows[0]
        v = pick(sel, "row", ("upper", "lower"), "upper")
        choices.append(["row", v, ["upper", "lower"]])
        return rows[0] if v == "upper" else rows[1]

    o_daily = od * 24 / dec(oq)
    if name == "ceftriaxone":
        reg = R(ud, uq)
        sev = dial != "none" or k["crcl"] <= 15
        r30 = dial != "none" or k["crcl"] <= 30
        if o_daily > 4000:
            flags.append("red")
        if item.get("liver") and r30 and o_daily > 2000:
            reg = R(D(2000), 24)
        if o_daily > 2000 and sev:
            cautions += 1
    elif name == "cefazolin":
        if dial == "HD":
            v = pick(sel, "path", ("idsa", "fogel"), "idsa")
            choices.append(["path", v, ["idsa", "fogel"]])
            dose = round_step(20 * k["w"], 500) if v == "idsa" else (D(750) if k["w"] < 50 else D(1000))
            reg = R(dose, None, hd="after")
        elif dial != "none":
            reg = R(D(1000), 12)
        else:
            row = row_choice(k["crcl"], "cefazolin")
            reg = {"R1": R(ud, uq), "R2": R(ud, max(uq, 8)), "R3": R(ud / 2, 12), "R4": R(ud / 2, 24)}[row]
    elif name == "ceftazidime":
        if dial == "HD":
            reg = R(D(1000), None, load=D(1000), hd="after")
        elif dial != "none":
            reg = R(D(500), 24, load=D(1000))
        else:
            auto = ud * 24 / uq >= 6000
            severe = item.get("severe") if item.get("severe") in (True, False) else auto
            row = row_choice(k["crcl"], "ceftazidime")
            if row == "R0":
                reg = R(ud, uq)
            else:
                d, q = {"R1": (1000, 12), "R2": (1000, 24), "R3": (500, 24), "R4": (500, 48)}[row]
                d = D(d) * (D("1.5") if severe else 1)
                reg = R(ud, uq) if ud * 24 / uq < d * 24 / q else R(d, q)
    elif name == "acyclovir":
        dw = k["w"]
        if k["obese"]:
            v = pick(sel, "wt", ("adj", "ibw"), "adj")
            choices.append(["wt", v, ["adj", "ibw"]])
            dw = k["adj"] if v == "adj" else k["ibw"]
        if dial == "HD":
            v = pick(sel, "path", ("label", "shc"), "label")
            choices.append(["path", v, ["label", "shc"]])
            reg = R(round_step(ud * D("0.5") * dw, 50), 24, hd="extraAfter" if v == "label" else "afterOnHD")
        elif dial != "none":
            reg = R(round_step(ud * D("0.5") * dw, 50), 24)
        else:
            kn, rn = bands_of(k["crclNorm"], "acyclovir")
            kr, rr = bands_of(k["crcl"], "acyclovir")
            if kn == "one" and kr == "one" and rn[0] == rr[0]:
                x = k["crclNorm"]
            else:
                v = pick(sel, "ctype", ("norm", "raw"), "norm")
                choices.append(["ctype", v, ["norm", "raw"]])
                x = k["crclNorm"] if v == "norm" else k["crcl"]
            row = row_choice(x, "acyclovir")
            pct, q = {"R1": (1, 8), "R2": (1, 12), "R3": (1, 24), "R4": (D("0.5"), 24)}[row]
            reg = R(round_step(ud * pct * dw, 50), q)
        if od > 20 * dw:
            flags.append("red")
    elif name == "acyclovir_po":
        table = ACY_PO.get((int(ud) if ud == int(ud) else None, uq))
        if table is None:
            nodata = True
        else:
            bk = "acyclovir_po_%d" % int(ud)
            if dial != "none":
                d, q = table[BANDS[bk][-1][0]]  # แถวล่างสุด 0-10
                reg = R(D(d), q, hd="extraAfter" if dial == "HD" else None)
            else:
                kn, rn = bands_of(k["crclNorm"], bk)
                kr, rr = bands_of(k["crcl"], bk)
                if kn == "one" and kr == "one" and rn[0] == rr[0]:
                    x = k["crclNorm"]
                else:
                    v = pick(sel, "ctype", ("norm", "raw"), "norm")
                    choices.append(["ctype", v, ["norm", "raw"]])
                    x = k["crclNorm"] if v == "norm" else k["crcl"]
                d, q = table[row_choice(x, bk)]
                reg = R(D(d), q)
    elif name == "meropenem":
        half = ud / 2
        if uq != 8 or ud not in (500, 1000, 2000):
            nodata = True
        elif dial == "HD":
            dose = D(500) if ud == 500 and path_choice("uk", "shc") == "shc" else half
            reg = R(dose, 24, hd="afterOnHD")
        elif dial != "none":
            full = ud == 500 or path_choice("neb", "ham") == "ham"
            reg = R(ud if full else half, 24)
        else:
            row = row_choice(k["crcl"], "meropenem")
            reg = R(ud if row in ("R1", "R2") else half, {"R1": 8, "R2": 12, "R3": 12, "R4": 24}[row])
    elif name == "piptazo":
        kind = {(D("4.5"), 8): "other", (D("4.5"), 6): "noso", (D("3.375"), 6): "other"}.get((ud, uq))
        if kind is None:
            nodata = True
        else:
            col = "HD" if dial == "HD" else "PD" if dial != "none" else row_choice(k["crcl"], "piptazo")
            if col == "R1":
                reg = R(ud, uq)
            else:
                src = "us"
                if ud == D("4.5") and col != "PD":
                    # 4.5 g ทุก 8 ชม. มีเฉพาะฉลากอังกฤษ ไม่ฟอกไตจึงแนะนำอังกฤษ นอกนั้นสหรัฐก่อน
                    src = path_choice("uk", "us") if uq == 8 and col != "HD" else path_choice("us", "uk")
                d, q = (PT_US[kind] if src == "us" else PT_UK)[col]
                extra = {"us": D("0.75"), "uk": D("2.25")}[src] if col == "HD" else None
                reg = R(D(d), q, hd="extraAfter" if extra else None, add=extra)
    elif name in ("amoxclav_iv", "amoxclav_po"):
        iv = name == "amoxclav_iv"
        if dial == "HD":
            reg = R(D(500), 24, load=D(1000), hd="endExtra") if iv else R(D(500), 24, hd="duringEnd")
        elif dial != "none":
            if iv:
                nodata = True
            else:
                reg = R(D(250), 12)
        else:
            row = row_choice(k["crcl"], "amoxclav")
            if row == "R1":
                reg = R(ud, uq)
            elif row == "R2":
                reg = R(D(500), 12, load=D(1000) if iv else None)
            else:
                reg = R(D(500), 24, load=D(1000) if iv else None)
        if not iv and od == 875 and (dial != "none" or k["crcl"] < 30):
            flags.append("yellow")

    ed = item.get("edit")
    if reg is not None and ed and pos(ed.get("d")) and (reg["q"] is None or ed.get("q") in ivs):
        reg = dict(reg, dose=dec(ed["d"]), q=None if reg["q"] is None else ed["q"])

    # เทียบคำสั่ง สเปกข้อ 6.6
    if reg is None or reg["dose"] is None:
        status = "none"
    elif reg["q"] is None or reg["hd"] is not None:
        status = "review"
    elif od == reg["dose"] and oq == reg["q"]:
        status = "ok"
    else:
        a, b = od * 24 / dec(oq), reg["dose"] * 24 / dec(reg["q"])
        status = "high" if a > b * D("1.001") else "low" if a < b * D("0.999") else "split"
    return {
        "ok": True, "nodata": nodata,
        "dose": num_out(reg["dose"]) if reg else None, "q": reg["q"] if reg else None,
        "load": num_out(reg["load"]) if reg else None, "hd": reg["hd"] if reg else None, "add": num_out(reg["add"]) if reg else None,
        "status": status, "choices": choices, "flags": flags, "cautions": cautions,
    }


def scenario(s):
    k = kidney(s["p"])
    if not k["ok"]:
        return {"k": {"ok": False, "unsupported": k["unsupported"]}}
    kk = {"ok": True, "crcl": num_out(k["crcl"]), "crclNorm": num_out(k["crclNorm"]), "key": k["key"], "obese": k["obese"], "light": k["light"]}
    if not s.get("item"):
        return {"k": kk}
    return {"k": kk, "r": drug(dict(s["item"], liver=s["item"].get("liver", False)), k)}
