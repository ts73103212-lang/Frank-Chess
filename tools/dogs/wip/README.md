# 作りかけのファビオとアーレ

できあがる前の犬を本編の試験に混ぜないために、f53bdc8 からの差分のまま置いてある。続きを始めるとき:

```bash
git worktree add -b wip-ale .cache/wt/ale f53bdc8 && cd .cache/wt/ale && git apply ../../../tools/dogs/wip/ale.patch   # fabio も同じ
```

- どこまでできたか、次にやること、残っているちがいは、差分の中の tools/dogs/<犬>.py の頭の注釈にある。
- 手本の絵は公開しない決まりなので、ここには無い。本人が送った立ち姿3面を .cache/look/<犬>/src/ に置き、`look.mjs refs` からやり直す。
- 2匹とも共通の道具に項目を足している（書かなければ今までと同じ、のつもり）。決定済みの3匹の --check と same は、まだ通していない。
- 2匹ができて本編に入れたら、このフォルダは消す。
