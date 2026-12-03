# 按章回放 Judge 并校准阈值

`eval:serial` 导出的 `report.json` 在 `judge_snapshots` 中保存当次 run 的每次 Judge 尝试，包含当时的章节窗口、悬置期待账本、实际提示、模型、判定和分数。报告含小说正文，按本地评审材料保管。

部署时先执行 `npm run db:deploy` 建立快照表。下一轮连载会在调用 Judge 前记录输入，再写入结果。同章重新生成会得到新的快照 ID。`response_model` 记录客户端解析出的模型配置名；供应商内部模型修订号可能不可见。

盲评前，从 `report.json` 提取含快照 ID 和原文的阅读清单。以下命令用 `jq` 生成每行一条稿件的 JSON 文件，评审人只需要这份清单。

```sh
jq -c '.run.id as $run | .judge_snapshots[] | {run_id: $run, chapter_index, snapshot_id: .id, messages}' report.json > blind.jsonl
```

阅读每行 `messages` 中当时的章节窗口，判断是否出现结构疲劳，把同一行的 `run_id`、`chapter_index` 和 `snapshot_id` 抄入标签文件。每个 run 一个文件，每章选择一份实际读过的稿件。

```json
{
  "run_id": "reviewed-run-id",
  "labels": [
    { "chapter_index": 21, "snapshot_id": "reviewed-attempt-id", "label": "good" },
    { "chapter_index": 22, "snapshot_id": "another-reviewed-attempt-id", "label": "fatiguing" }
  ]
}
```

每份计分标签都需要 `snapshot_id`。作者可能在 Judge 调用后人工改稿，诊断存储中断也可能遗漏后续重试。即使报告只留有一次尝试，单凭章号也无法确定所读稿件。没有 ID 的历史标签可用于盘点覆盖情况，匹配状态为 `no_snapshot`、`snapshot_id_required` 或 `multiple_attempts`，各项评分将其计为 `unknown`。回放只读取本地 JSON，无需数据库、模型或 API Key。

```sh
npm run --silent eval:calibrate -- --report artifacts/my-run/report.json --labels labels.json --floors 60,70,75,80,85 --judge-thresholds 4,5,6
```

- `simulated_judge_blocks` 列出所有存在有效判定且模拟拦截的尝试，允许未标注章节。按章重试时，每个 ID 对应一稿。
- `judge` 对照人工标签和快照中的 Judge 决定。当前规则在三个宏观维度均分严格低于 5/10 时模拟拦截。
- `judge_macro_thresholds` 独立扫描 0–10 的宏观分阈值（默认 5），严格使用“小于”。例如宏观分 5 在阈值 5 时放行，在阈值 6 时模拟拦截。报告保留原始模拟决定。
- `chapters_without_snapshot` 列出报告中缺快照的章节，`unscored_judge_attempts` 列出有记录但缺有效判定的尝试。
- `heuristic_floor_only` 按 0–100 的启发式总分对候选阈值分别统计，对冷启动窗口沿用产品的豁免规则。每章的 `recorded_gate_pass` 记录 Judge 判定前的质量检查结果，已包含 Critic 等条件。章节能否定稿还取决于 Judge 的执行模式、剧情状态校验和伏笔回收期限。人工标签描述的维度是读者感受到的结构疲劳。
- 各表的 `false_positives` 为好章被拦，`false_negatives` 为腻章被放行。`matched` 是有确定决定并参与分母的标注数，`unknown` 单列缺快照、无法辨认稿次或判定失败。Judge 调用失败时，该次已记录的启发式总分仍可参加启发式比较。
- 退出码 0 表示至少有一个可比 Judge 样本。2 表示该表没有可比样本，JSON 仍照常输出。1 表示文件、格式或运行 ID 有误。

第三轮的七个人工标签见 [serial-valid3.json](labels/serial-valid3.json)。旧报告没有按章保存当时的账本，脚本会报告缺失。这七个标签只属于该轮，不可套用到新生成的同号章节。确定产品默认值还需要在新快照上新增对应的盲评标签，并比较各阈值误拦及漏判的实际章数。
