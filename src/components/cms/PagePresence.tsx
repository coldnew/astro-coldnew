import { useEffect, useRef, useState } from 'react';
import { uniqueId } from './browser-utils';
import {
  subscribeWorkspaceEvents,
  workspaceStreamId,
} from './workspace-events';

type Peer = { sessionId: string; state: 'viewing' | 'editing' | 'ai' };
type Snapshot = { pageId: string; sessions: Peer[] };

export function PagePresence({
  pageId,
  editing,
}: {
  pageId?: string;
  editing: boolean;
}) {
  const [sessionId] = useState(() => uniqueId());
  const sequence = useRef(0);
  const editingRef = useRef(editing);
  editingRef.current = editing;
  const sendRef = useRef<(() => void) | undefined>(undefined);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [connected, setConnected] = useState(false);
  // "Connecting" only after a noticeable wait: shown for the few dozen
  // milliseconds a normal open takes, it made the top bar wrap and the note
  // jump on a phone.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!pageId) return;
    const timer = window.setTimeout(() => setSlow(true), 1500);
    return () => window.clearTimeout(timer);
  }, [pageId]);
  const [heartbeatOk, setHeartbeatOk] = useState(false);

  useEffect(() => {
    if (!pageId) return;
    let active = true;
    setSnapshot(undefined);
    setConnected(false);
    setHeartbeatOk(false);
    // Presence arrives on the tab's shared event stream (see
    // workspace-events): each heartbeat names the stream, and the server
    // sends this page's presence through it.
    const payload = (state: 'viewing' | 'editing' | 'closed') => ({
      sessionId,
      pageId,
      state,
      sequence: ++sequence.current,
      streamId: workspaceStreamId(),
    });
    let latestHeartbeat = 0;
    const send = () => {
      const input = payload(editingRef.current ? 'editing' : 'viewing');
      latestHeartbeat = input.sequence;
      void fetch('/api/workspace/presence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
        signal: AbortSignal.timeout(8000),
      })
        .then((response) => {
          if (active && latestHeartbeat === input.sequence)
            setHeartbeatOk(response.ok);
        })
        .catch(() => {
          if (active && latestHeartbeat === input.sequence)
            setHeartbeatOk(false);
        });
    };
    const closeSession = () => {
      const body = JSON.stringify(payload('closed'));
      void fetch('/api/workspace/presence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
      }).catch(() => {});
    };
    const receive = (data: unknown) => {
      try {
        const value = data as Snapshot;
        if (
          active &&
          value.pageId === pageId &&
          Array.isArray(value.sessions) &&
          value.sessions.every(
            (peer) =>
              typeof peer.sessionId === 'string' &&
              ['viewing', 'editing', 'ai'].includes(peer.state)
          )
        ) {
          setSnapshot(value);
          setConnected(true);
        }
      } catch {
        // Reconnection supplies a complete snapshot.
      }
    };
    const stopPresence = subscribeWorkspaceEvents('presence', receive);
    const stopError = subscribeWorkspaceEvents('error', () => {
      if (active) setConnected(false);
    });
    // A (re)connected stream: subscribe it to this page.
    const stopHello = subscribeWorkspaceEvents('hello', send);
    sendRef.current = send;
    send();
    const timer = window.setInterval(send, 15000);
    window.addEventListener('online', send);
    window.addEventListener('pageshow', send);
    window.addEventListener('pagehide', closeSession);
    return () => {
      active = false;
      sendRef.current = undefined;
      window.clearInterval(timer);
      window.removeEventListener('online', send);
      window.removeEventListener('pageshow', send);
      window.removeEventListener('pagehide', closeSession);
      stopPresence();
      stopError();
      stopHello();
      closeSession();
    };
  }, [pageId, sessionId]);

  useEffect(() => {
    void editing;
    void pageId;
    sendRef.current?.();
  }, [editing, pageId]);

  if (!pageId) return null;
  if (!connected || !heartbeatOk || snapshot?.pageId !== pageId)
    return !slow ? null : (
      <span className="cms-page-presence" role="status">
        同頁連線確認中
      </span>
    );
  const peers = snapshot.sessions.filter(
    (peer) => peer.sessionId !== sessionId
  );
  if (!peers.length) return null;
  const ai = peers.some((peer) => peer.state === 'ai');
  const windows = peers.filter((peer) => peer.state !== 'ai');
  const editors = windows.filter((peer) => peer.state === 'editing').length;
  return (
    <span
      className="cms-page-presence"
      role="status"
      data-ai={ai || undefined}
      // Only viewers, nobody editing: phones leave this out of the bar.
      data-quiet={(!ai && !editors) || undefined}
    >
      {[
        ai && 'AI 正在修改此頁',
        editors
          ? `${editors} 個其他視窗正在編輯`
          : windows.length
            ? `${windows.length} 個其他視窗正在檢視`
            : '',
      ]
        .filter(Boolean)
        .join('・')}
    </span>
  );
}
