import { useEffect, useRef, useState } from 'react';
import { Avatar2D, type AvatarProps } from './Avatar2D';

export function Avatar({
  companionId,
  ...props
}: AvatarProps & { companionId?: string }) {
  const renderer = props.appearance?.renderer;
  if (renderer === 'vrm' && companionId) {
    return (
      <AvatarCanvas
        key={`vrm-${companionId}`}
        mode="vrm"
        companionId={companionId}
        {...props}
      />
    );
  }
  if (renderer === '3d') {
    return <AvatarCanvas key="3d" mode="3d" {...props} />;
  }
  return <Avatar2D {...props} />;
}

function AvatarCanvas({
  mode,
  companionId,
  ...props
}: AvatarProps & { mode: '3d' | 'vrm'; companionId?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const current = useRef(props);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>(
    'loading'
  );
  useEffect(() => {
    current.current = props;
  });
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const fail = () => {
      if (signal.aborted) return;
      controller.abort();
      setStatus('failed');
    };
    const start = async () => {
      if (signal.aborted || !canvas.current) return;
      if (mode === 'vrm' && companionId) {
        const { showVrm } = await import('./avatar-vrm');
        if (signal.aborted || !canvas.current) return;
        await showVrm(
          canvas.current,
          companionId,
          () => current.current,
          signal,
          fail
        );
      } else {
        const { showBuiltIn3D } = await import('./avatar-3d');
        if (signal.aborted || !canvas.current) return;
        showBuiltIn3D(canvas.current, () => current.current, signal, fail);
      }
      if (!signal.aborted) setStatus('ready');
    };
    start().catch(fail);
    return () => controller.abort();
  }, [mode, companionId]);

  const strength =
    props.emotion === 'neutral'
      ? 0
      : Math.max(0, Math.min(1, props.intensity ?? 1));
  return (
    <div
      className="companion-vrm"
      data-status={status}
      data-intensity={strength.toFixed(1)}
      data-action={props.action}
      data-shape={props.shape ?? 'aa'}
    >
      {status !== 'ready' && <Avatar2D {...props} />}
      {status === 'failed' && !props.onTouch && (
        <span role="status">無法顯示 3D 角色，已改用 2D 插畫</span>
      )}
      <canvas
        ref={canvas}
        aria-hidden={status !== 'ready'}
        role="img"
        aria-label={`角色，表情：${props.emotion}`}
        onClick={(event) => {
          const { top, height } = event.currentTarget.getBoundingClientRect();
          const y = (event.clientY - top) / height;
          props.onTouch?.(y < 0.3 ? 'head' : y < 0.63 ? 'face' : 'body');
        }}
      />
    </div>
  );
}
