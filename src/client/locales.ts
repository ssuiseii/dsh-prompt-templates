/** Locale-owned copy for experimental prompt templates. */
import type {} from '@deepseek-ai/dsh-client-ui-slots/client'

/** Dictionary namespace for every prompt-template control. */
export const NS = 'prompt-templates'

/** Chinese dictionary and key source. */
export const zh = {
  'command.label': '使用模板',
  'command.description': '将提示模板插入草稿',
  'card.aria': '提示模板',
  'search.placeholder': '搜索模板',
  'search.aria': '搜索提示模板',
  'listbox.aria': '提示模板',
  'refresh': '刷新模板',
  'close': '关闭',
  'loading': '正在加载模板…',
  'error.title': '无法加载模板',
  'retry': '重试',
  'empty': '尚无模板。在项目中的 .dsh/prompts 或所有项目共用的 ~/.dsh/prompts 里添加 Markdown 文件。',
  'noResults': '没有与搜索匹配的模板',
  'source.project': '项目',
  'source.user': '用户',
  'diagnostics.one': '1 个模板文件已被跳过：{message}',
  'diagnostics.many': '{count} 个模板文件已被跳过。第一个：{message}',
  'notice.insertFailed': '无法插入该模板。草稿可能已经更改，请重试。',
  'notice.fillFailed': '无法填入该占位符。草稿可能已经更改，请重试。',
  'navigator.regionAria': '模板占位符',
  'navigator.title': '填写 {name}',
  'navigator.dismiss': '关闭占位符填写',
  'navigator.fill': '填入',
  'navigator.inputAria': '[{name}] 的值',
}

/** Every dictionary key. */
export type PromptTemplatesKey = keyof typeof zh

/** English dictionary with the same complete key set. */
export const en: Record<PromptTemplatesKey, string> = {
  'command.label': 'Use template',
  'command.description': 'Insert a prompt template into the draft',
  'card.aria': 'Prompt templates',
  'search.placeholder': 'Search templates',
  'search.aria': 'Search prompt templates',
  'listbox.aria': 'Prompt templates',
  'refresh': 'Refresh templates',
  'close': 'Close',
  'loading': 'Loading templates…',
  'error.title': 'Could not load templates',
  'retry': 'Retry',
  'empty': 'No templates yet. Add Markdown files to .dsh/prompts in your project, or to ~/.dsh/prompts for all projects.',
  'noResults': 'No templates match your search',
  'source.project': 'Project',
  'source.user': 'User',
  'diagnostics.one': '1 template file was skipped: {message}',
  'diagnostics.many': '{count} template files were skipped. First: {message}',
  'notice.insertFailed': 'The template could not be inserted. The draft may have changed; try again.',
  'notice.fillFailed': 'The placeholder could not be filled. The draft may have changed; try again.',
  'navigator.regionAria': 'Template placeholders',
  'navigator.title': 'Fill in {name}',
  'navigator.dismiss': 'Dismiss placeholder filling',
  'navigator.fill': 'Fill',
  'navigator.inputAria': 'Value for [{name}]',
}

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Experimental prompt-template card and placeholder navigator copy. */
    'prompt-templates': PromptTemplatesKey
  }
}

/** Japanese copy, checked against the English keys. */
export const ja = {
  'command.label': 'テンプレートを使う',
  'command.description': 'プロンプトテンプレートを下書きに挿入',
  'card.aria': 'プロンプトテンプレート',
  'search.placeholder': 'テンプレートを検索',
  'search.aria': 'プロンプトテンプレートを検索',
  'listbox.aria': 'プロンプトテンプレート',
  'refresh': 'テンプレートを更新',
  'close': '閉じる',
  'loading': 'テンプレートを読み込んでいます…',
  'error.title': 'テンプレートを読み込めませんでした',
  'retry': '再試行',
  'empty': 'テンプレートはまだありません。プロジェクトの .dsh/prompts、またはすべてのプロジェクト共通の ~/.dsh/prompts に Markdown ファイルを追加してください。',
  'noResults': '検索に一致するテンプレートはありません',
  'source.project': 'プロジェクト',
  'source.user': 'ユーザー',
  'diagnostics.one': 'テンプレートファイル 1 件がスキップされました：{message}',
  'diagnostics.many': 'テンプレートファイル {count} 件がスキップされました。最初：{message}',
  'notice.insertFailed': 'テンプレートを挿入できませんでした。下書きが変更されている可能性があります。もう一度お試しください。',
  'notice.fillFailed': 'プレースホルダーを入力できませんでした。下書きが変更されている可能性があります。もう一度お試しください。',
  'navigator.regionAria': 'テンプレートのプレースホルダー',
  'navigator.title': '{name} を入力',
  'navigator.dismiss': 'プレースホルダー入力を閉じる',
  'navigator.fill': '入力',
  'navigator.inputAria': '[{name}] の値',
} satisfies Record<keyof typeof en, string>

/** Spanish copy, checked against the English keys. */
export const es = {
  'command.label': 'Usar plantilla',
  'command.description': 'Insertar una plantilla de prompt en el borrador',
  'card.aria': 'Plantillas de prompt',
  'search.placeholder': 'Buscar plantillas',
  'search.aria': 'Buscar plantillas de prompt',
  'listbox.aria': 'Plantillas de prompt',
  'refresh': 'Actualizar plantillas',
  'close': 'Cerrar',
  'loading': 'Cargando plantillas…',
  'error.title': 'No se pudieron cargar las plantillas',
  'retry': 'Reintentar',
  'empty': 'Aún no hay plantillas. Añade archivos Markdown a .dsh/prompts en tu proyecto o a ~/.dsh/prompts para todos los proyectos.',
  'noResults': 'Ninguna plantilla coincide con tu búsqueda',
  'source.project': 'Proyecto',
  'source.user': 'Usuario',
  'diagnostics.one': 'Se omitió 1 archivo de plantilla: {message}',
  'diagnostics.many': 'Se omitieron {count} archivos de plantilla. Primero: {message}',
  'notice.insertFailed': 'No se pudo insertar la plantilla. El borrador puede haber cambiado; inténtalo de nuevo.',
  'notice.fillFailed': 'No se pudo completar el marcador. El borrador puede haber cambiado; inténtalo de nuevo.',
  'navigator.regionAria': 'Marcadores de la plantilla',
  'navigator.title': 'Completar {name}',
  'navigator.dismiss': 'Descartar el relleno de marcadores',
  'navigator.fill': 'Completar',
  'navigator.inputAria': 'Valor para [{name}]',
} satisfies Record<keyof typeof en, string>

/** French copy, checked against the English keys. */
export const fr = {
  'command.label': 'Utiliser un modèle',
  'command.description': 'Insérer un modèle de prompt dans le brouillon',
  'card.aria': 'Modèles de prompt',
  'search.placeholder': 'Rechercher des modèles',
  'search.aria': 'Rechercher des modèles de prompt',
  'listbox.aria': 'Modèles de prompt',
  'refresh': 'Actualiser les modèles',
  'close': 'Fermer',
  'loading': 'Chargement des modèles…',
  'error.title': 'Impossible de charger les modèles',
  'retry': 'Réessayer',
  'empty': 'Aucun modèle pour le moment. Ajoutez des fichiers Markdown à .dsh/prompts dans votre projet ou à ~/.dsh/prompts pour tous les projets.',
  'noResults': 'Aucun modèle ne correspond à votre recherche',
  'source.project': 'Projet',
  'source.user': 'Utilisateur',
  'diagnostics.one': '1 fichier de modèle a été ignoré : {message}',
  'diagnostics.many': '{count} fichiers de modèle ont été ignorés. Premier : {message}',
  'notice.insertFailed': 'Le modèle n’a pas pu être inséré. Le brouillon a peut-être changé ; réessayez.',
  'notice.fillFailed': 'L’espace réservé n’a pas pu être rempli. Le brouillon a peut-être changé ; réessayez.',
  'navigator.regionAria': 'Espaces réservés du modèle',
  'navigator.title': 'Remplir {name}',
  'navigator.dismiss': 'Fermer le remplissage des espaces réservés',
  'navigator.fill': 'Remplir',
  'navigator.inputAria': 'Valeur pour [{name}]',
} satisfies Record<keyof typeof en, string>

/** German copy, checked against the English keys. */
export const de = {
  'command.label': 'Vorlage verwenden',
  'command.description': 'Eine Prompt-Vorlage in den Entwurf einfügen',
  'card.aria': 'Prompt-Vorlagen',
  'search.placeholder': 'Vorlagen suchen',
  'search.aria': 'Prompt-Vorlagen suchen',
  'listbox.aria': 'Prompt-Vorlagen',
  'refresh': 'Vorlagen aktualisieren',
  'close': 'Schließen',
  'loading': 'Vorlagen werden geladen…',
  'error.title': 'Vorlagen konnten nicht geladen werden',
  'retry': 'Erneut versuchen',
  'empty': 'Noch keine Vorlagen. Füge Markdown-Dateien zu .dsh/prompts in deinem Projekt oder zu ~/.dsh/prompts für alle Projekte hinzu.',
  'noResults': 'Keine Vorlage entspricht deiner Suche',
  'source.project': 'Projekt',
  'source.user': 'Benutzer',
  'diagnostics.one': '1 Vorlagendatei wurde übersprungen: {message}',
  'diagnostics.many': '{count} Vorlagendateien wurden übersprungen. Erste: {message}',
  'notice.insertFailed': 'Die Vorlage konnte nicht eingefügt werden. Der Entwurf wurde möglicherweise geändert; versuche es erneut.',
  'notice.fillFailed': 'Der Platzhalter konnte nicht ausgefüllt werden. Der Entwurf wurde möglicherweise geändert; versuche es erneut.',
  'navigator.regionAria': 'Platzhalter der Vorlage',
  'navigator.title': '{name} ausfüllen',
  'navigator.dismiss': 'Platzhalter-Ausfüllung schließen',
  'navigator.fill': 'Ausfüllen',
  'navigator.inputAria': 'Wert für [{name}]',
} satisfies Record<keyof typeof en, string>

/** Russian copy, checked against the English keys. */
export const ru = {
  'command.label': 'Использовать шаблон',
  'command.description': 'Вставить шаблон промпта в черновик',
  'card.aria': 'Шаблоны промптов',
  'search.placeholder': 'Поиск шаблонов',
  'search.aria': 'Поиск шаблонов промптов',
  'listbox.aria': 'Шаблоны промптов',
  'refresh': 'Обновить шаблоны',
  'close': 'Закрыть',
  'loading': 'Загрузка шаблонов…',
  'error.title': 'Не удалось загрузить шаблоны',
  'retry': 'Повторить',
  'empty': 'Шаблонов пока нет. Добавьте Markdown-файлы в .dsh/prompts вашего проекта или в ~/.dsh/prompts для всех проектов.',
  'noResults': 'Нет шаблонов, соответствующих поиску',
  'source.project': 'Проект',
  'source.user': 'Пользователь',
  'diagnostics.one': 'Пропущен 1 файл шаблона: {message}',
  'diagnostics.many': 'Пропущено файлов шаблонов: {count}. Первый: {message}',
  'notice.insertFailed': 'Не удалось вставить шаблон. Черновик мог измениться; попробуйте ещё раз.',
  'notice.fillFailed': 'Не удалось заполнить заполнитель. Черновик мог измениться; попробуйте ещё раз.',
  'navigator.regionAria': 'Заполнители шаблона',
  'navigator.title': 'Заполнить {name}',
  'navigator.dismiss': 'Закрыть заполнение заполнителей',
  'navigator.fill': 'Заполнить',
  'navigator.inputAria': 'Значение для [{name}]',
} satisfies Record<keyof typeof en, string>

/** Portuguese copy, checked against the English keys. */
export const pt = {
  'command.label': 'Usar modelo',
  'command.description': 'Inserir um modelo de prompt no rascunho',
  'card.aria': 'Modelos de prompt',
  'search.placeholder': 'Pesquisar modelos',
  'search.aria': 'Pesquisar modelos de prompt',
  'listbox.aria': 'Modelos de prompt',
  'refresh': 'Atualizar modelos',
  'close': 'Fechar',
  'loading': 'A carregar modelos…',
  'error.title': 'Não foi possível carregar os modelos',
  'retry': 'Tentar novamente',
  'empty': 'Ainda não há modelos. Adicione ficheiros Markdown a .dsh/prompts no seu projeto ou a ~/.dsh/prompts para todos os projetos.',
  'noResults': 'Nenhum modelo corresponde à sua pesquisa',
  'source.project': 'Projeto',
  'source.user': 'Utilizador',
  'diagnostics.one': '1 ficheiro de modelo foi ignorado: {message}',
  'diagnostics.many': '{count} ficheiros de modelo foram ignorados. Primeiro: {message}',
  'notice.insertFailed': 'Não foi possível inserir o modelo. O rascunho pode ter mudado; tente novamente.',
  'notice.fillFailed': 'Não foi possível preencher o marcador. O rascunho pode ter mudado; tente novamente.',
  'navigator.regionAria': 'Marcadores do modelo',
  'navigator.title': 'Preencher {name}',
  'navigator.dismiss': 'Fechar o preenchimento de marcadores',
  'navigator.fill': 'Preencher',
  'navigator.inputAria': 'Valor para [{name}]',
} satisfies Record<keyof typeof en, string>
