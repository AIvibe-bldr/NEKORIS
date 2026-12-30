# 人の動きの変換

`play2/assets/motion.bin` は、CMU Graphics Lab Motion Capture Database の記録を、住人ふたりの骨格に写したもの。

| 動き | 記録 |
|---|---|
| 歩く（男性 / 女性） | 35_01 / 07_01 |
| 走る（腕の振りは、男性 1.45 倍、女性 1.7 倍に大きくしている） | 35_24 |
| 座る・立つ・座って待つ | 14_31 |
| 立って待つ（男性 / 女性） | 40_10 / 40_11 |

作り直すには、BVH 版（https://github.com/una-dinosauria/cmu-mocap の `data/`）から上の7ファイルを1つのフォルダに置き、numpy と scipy を入れて次を実行する。

```bash
python3 tools/mocap/bake.py <BVHのフォルダ> play2/assets/motion.bin
```

利用条件（同梱の READMEFIRST.txt より）: "This data is free for use in research and commercial projects worldwide."

The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.
