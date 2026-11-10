export type GitRemoteSnapshot = {
  scope: 'repository';
  observation: 'local-tracking';
  state:
    | 'unborn'
    | 'detached'
    | 'unconfigured'
    | 'missing'
    | 'current'
    | 'ahead'
    | 'behind'
    | 'diverged';
  upstream: string | null;
  remote: string | null;
  ahead: number | null;
  behind: number | null;
};

const messages: Record<GitRemoteSnapshot['state'], string> = {
  unborn: '尚無提交，無法比較上游版本。',
  detached: '目前為分離 HEAD，請先在 Git 中切換到分支。',
  unconfigured: '目前分支未設定上游。',
  missing: '尚無上游的本機版本記錄；無法判定差異。',
  current: '目前提交與上游的本機記錄相同。',
  ahead: '有本機提交尚未出現在上游的本機記錄中。',
  behind: '上游的本機記錄有較新的提交。',
  diverged: '雙方已有不同提交；需要處理分歧，不能直接快轉。',
};

export function GitRemoteStatus({ snapshot }: { snapshot: GitRemoteSnapshot }) {
  return (
    <section aria-label="Git 上游狀態">
      <h3>上游版本</h3>
      <p>{messages[snapshot.state]}</p>
      {snapshot.upstream && (
        <p>
          上游：{snapshot.upstream}
          {snapshot.remote === '.' && '（本機分支）'}
        </p>
      )}
      {snapshot.ahead !== null && snapshot.behind !== null && (
        <p>
          本機獨有 {snapshot.ahead} 個提交 · 上游記錄獨有 {snapshot.behind}{' '}
          個提交
        </p>
      )}
      <p>
        依最後一次取得的本機記錄比較，開啟或重新讀取面板不會連線檢查遠端。
        提交數量涵蓋整個 repository，包含來源清單以外的檔案。
      </p>
    </section>
  );
}
