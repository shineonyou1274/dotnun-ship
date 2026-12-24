"""회색 배경을 지우고, 한 장에 여럿인 그림을 한 명·한 자세씩 잘라 images/cut 에 저장한다.
실행:  python tools/cut_sprites.py
"""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "images"
OUT = SRC / "cut"
OUT.mkdir(exist_ok=True)

POSES = ["working", "blocked", "resting"]  # 상태 그림의 왼쪽부터 순서
JOBS = [  # (원본 파일, 잘라 낸 조각 이름들)
    ("crew_three.png", ["pink_base", "blue_base", "yellow_base"]),
    ("jini.png", ["jini_base"]),
    ("jemini.png", ["jemini_base"]),
    ("crew_three2.png", ["orange_base", "teal_base", "red_base"]),
] + [(f"{who}_states.png", [f"{who}_{p}" for p in POSES]) for who in ["pink", "blue", "yellow", "jini", "jemini", "orange", "teal", "red"]]


def remove_background(rgb):
    """가장자리에서 이어진 회색만 배경으로 보고 투명하게 만든다."""
    a = rgb.astype(np.int16)
    sat = a.max(axis=2) - a.min(axis=2)
    lum = a.mean(axis=2)
    gray = (sat <= 16) & (lum >= 165) & (lum <= 238)
    labels, _ = ndi.label(gray)
    edge = np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]]))
    bg = np.isin(labels, edge[edge != 0])
    bg = ndi.binary_dilation(bg, iterations=1)  # 테두리에 남는 회색 한 줄 제거
    alpha = np.where(bg, 0.0, 255.0)

    # 경보등 둘레의 붉은 빛: 회색에 붉은 기가 섞인 부분은 붉은 정도만큼만 보이게 한다.
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    redness = r - (g + b) / 2
    glow = (~bg) & (redness > 6) & (redness < 70) & (np.abs(g - b) < 14) & (lum > 150)
    glow_lab, _ = ndi.label(glow)
    touch = np.unique(glow_lab[ndi.binary_dilation(bg, iterations=2) & glow])
    glow = np.isin(glow_lab, touch[touch != 0])
    alpha = np.where(glow, np.clip(redness * 255 / 70, 0, 255), alpha)
    out = rgb.copy()
    out[glow] = (255, 70, 70)

    alpha = np.minimum(alpha, ndi.gaussian_filter(alpha, 0.7))  # 가장자리 부드럽게
    return np.dstack([out, alpha.astype(np.uint8)])


def split_columns(rgba, n):
    """빈 세로 줄을 기준으로 n개 조각으로 나눈다."""
    solid = ndi.binary_opening(rgba[..., 3] > 40, iterations=2)
    cols = solid.any(axis=0)
    runs, start = [], None
    for x, on in enumerate(np.append(cols, False)):
        if on and start is None:
            start = x
        elif not on and start is not None:
            runs.append([start, x])
            start = None
    while len(runs) > n:  # 가장 좁은 틈부터 합친다
        gaps = [runs[i + 1][0] - runs[i][1] for i in range(len(runs) - 1)]
        i = int(np.argmin(gaps))
        runs[i][1] = runs.pop(i + 1)[1]
    if len(runs) != n:
        raise SystemExit(f"조각 수가 맞지 않습니다: {len(runs)}개 (기대 {n}개)")
    parts = []
    for x0, x1 in runs:
        piece = rgba[:, max(0, x0 - 6):x1 + 6]
        rows = np.where((piece[..., 3] > 40).any(axis=1))[0]
        parts.append(piece[max(0, rows[0] - 6):rows[-1] + 6])
    return parts


def clear_glass(part):
    """수면 캡슐의 유리 안쪽 회색을 반투명하게 바꿔, 뒤의 방이 비쳐 보이게 한다."""
    a = part.astype(np.int16)
    sat = a[..., :3].max(axis=2) - a[..., :3].min(axis=2)
    lum = a[..., :3].mean(axis=2)
    glass = (part[..., 3] > 200) & (sat <= 24) & (lum >= 180) & (lum <= 246)
    labels, n = ndi.label(glass)
    if n:
        sizes = ndi.sum(glass, labels, range(1, n + 1))
        big = np.isin(labels, 1 + np.where(sizes > 2000)[0])
        part[big, :3] = (235, 244, 255)
        part[big, 3] = 70
    return part


MAX_H = 440  # 화면에 쓰는 크기에 맞춰 줄인다

for src, names in JOBS:
    rgba = remove_background(np.array(Image.open(SRC / src).convert("RGB")))
    for name, part in zip(names, split_columns(rgba, len(names))):
        if name.endswith("_resting"):
            part = clear_glass(part.copy())
        im = Image.fromarray(part, "RGBA")
        if im.height > MAX_H:
            im = im.resize((round(im.width * MAX_H / im.height), MAX_H), Image.LANCZOS)
        im.save(OUT / f"{name}.png", optimize=True)
        print(f"{src} -> cut/{name}.png  {part.shape[1]}x{part.shape[0]}")
