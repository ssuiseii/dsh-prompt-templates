提示词模板把你反复使用的提示词变成一个 Markdown 文件，你可以从输入框的 "+" 卡片中挑选它。选择**使用模板**，选中一个模板后，它的文本会作为普通可编辑文本插入到光标处的草稿中。写成 `[name]` 的占位符会列在输入框上方，供你在发送前逐个就地填写。

模板存放在项目内的 `.dsh/prompts` 中，或存放在对所有项目生效的 `~/.dsh/prompts` 中；项目模板会替换同名的用户模板。把[示例模板](examples/audit.md)之一——[audit](examples/audit.md)、[red-team](examples/red-team.md) 或 [code-review](examples/code-review.md)——复制到任一文件夹，再按你自己的工作改写措辞和占位符。
