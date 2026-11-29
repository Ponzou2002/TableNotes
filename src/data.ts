export type ColumnType = 'text' | 'status' | 'checkbox' | 'thread' | 'date'
export type Column = { id: string; name: string; type: ColumnType; width?: number; listId?: string }
export const columnTypes = [
  { value: 'text', label: 'テキスト' },
  { value: 'status', label: 'ドロップダウンリスト' },
  { value: 'checkbox', label: 'チェックボックス' },
  { value: 'thread', label: 'スレッド' },
] as const
export type Row = { id: string; cells: Record<string, string>; parentId: string | null; collapsed: boolean }
export type Sheet = { id: string; name: string; description: string; icon: string; folderId?: string; mainColumnId: string; columns: Column[]; rows: Row[] }
export type WorkspaceFolder = { id: string; name: string; parentId?: string }
export type DropdownList = { id: string; name: string; options: string[] }
export type WorkspaceContents = { sheets: Sheet[]; folders?: WorkspaceFolder[]; lists?: DropdownList[] }
export type NamedWorkspace = WorkspaceContents & { id: string; name: string }
export type Workspace = WorkspaceContents & {
  version: 1
  defaultWorkspaceName?: string
  defaultWorkspaceDeleted?: true
  workspaces?: NamedWorkspace[]
}
export const uid = () => crypto.randomUUID?.() ??
  Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
export function createSheet(name: string, icon = 'table'): Sheet {
  return { id: uid(), name, icon, mainColumnId: 'title', description: '考えたこと、気になったこと。自由に書き留めましょう。', columns: [{ id: 'title', name: 'タイトル', type: 'text' }], rows: [] }
}
export function seed(): Workspace {
  const columns: Column[] = [{ id: 'title', name: 'タイトル', type: 'text' }, { id: 'status', name: 'ステータス', type: 'status' }, { id: 'category', name: 'カテゴリ', type: 'text' }, { id: 'date', name: '日付', type: 'date' }, { id: 'note', name: 'メモ', type: 'text' }]
  const entries = [
    ['新しいアイデアを集める', '進行中', 'アイデア', '2026-10-20', '小さなひらめきも、まずはここに。'],
    ['読んでおきたい本のリスト', '未着手', '暮らし', '2026-10-21', 'デザイン、建築、そして少しの小説。'],
    ['週末のコーヒーショップ巡り', '未着手', '暮らし', '2026-10-24', '気になっていたあのお店へ。'],
    ['Webサイトの参考デザイン', 'レビュー', 'デザイン', '2026-10-22', '余白とタイポグラフィに注目する'],
    ['チームのふりかえり', '完了', '仕事', '2026-10-19', 'よかったこと、次に試したいこと'],
    ['いつか作りたいもの', '進行中', 'アイデア', '', '日々を少しだけ楽しくするツール'],
    ['旅の行き先を考える', '未着手', '暮らし', '', '瀬戸内の島々、秋の京都'],
    ['お気に入りの言葉', '完了', 'インスピレーション', '2026-10-18', '思考を整理すると、新しい景色が見えてくる。'],
  ]
  return { version: 1, sheets: [{ id: uid(), name: 'アイデアノート', mainColumnId: 'title', icon: 'sparkles', description: '日々のひらめきから、次のプロジェクトまで。思いついたことを自由に。', columns, rows: entries.map(values => ({ id: uid(), parentId: null, collapsed: false, cells: Object.fromEntries(columns.map((col, i) => [col.id, values[i]])) })) }, { ...createSheet('プロジェクト', 'folder'), description: '取り組みたいことを、一歩ずつ。' }, { ...createSheet('読書リスト', 'book'), description: '本から広がる、新しい世界。' }] }
}

