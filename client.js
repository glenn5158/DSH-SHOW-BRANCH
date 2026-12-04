window.__ModuleLoader__.load({
  id: 'dsh-composer-git-branch',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    // The composer tool row renders in both the hero (blank new Session) and the
    // active composer, while the dock below the card only renders once a
    // conversation is under way.
    const slot = 'conversation.input.left';
    const namespace = 'composer-git-branch';
    const route = '/_dsh-local/git-branch';
    const style = {
      display: 'inline-flex', alignItems: 'center', gap: 4, minWidth: 0,
      maxWidth: 'min(12rem, 30vw)', fontSize: '0.75rem', lineHeight: '1.4',
      color: 'var(--dsw-alias-label-secondary)', verticalAlign: 'middle',
    };
    const textStyle = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

    function Branch({ sessionId, t }) {
      const [head, setHead] = React.useState(null);
      React.useEffect(() => {
        if (!sessionId) return;
        const controller = new AbortController();
        let timer;
        let inFlight = false;
        async function refresh() {
          if (controller.signal.aborted || document.hidden || inFlight) return;
          clearTimeout(timer);
          inFlight = true;
          try {
            const response = await fetch(`${route}?session=${encodeURIComponent(sessionId)}`, {
              mode: 'same-origin', credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
            });
            const value = response.ok ? await response.json() : null;
            if (controller.signal.aborted) return;
            const next = value && (value.kind === 'branch' || value.kind === 'detached')
              && typeof value.value === 'string' && value.value ? value : null;
            setHead(previous => previous?.kind === next?.kind && previous?.value === next?.value ? previous : next);
          } catch {
            if (!controller.signal.aborted) setHead(null);
          } finally {
            inFlight = false;
            if (!document.hidden && !controller.signal.aborted) timer = setTimeout(refresh, 8000);
          }
        }
        function onVisibility() {
          if (document.hidden) clearTimeout(timer);
          else refresh();
        }
        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('focus', refresh);
        refresh();
        return () => {
          controller.abort();
          clearTimeout(timer);
          document.removeEventListener('visibilitychange', onVisibility);
          window.removeEventListener('focus', refresh);
        };
      }, [sessionId]);

      if (!head) return null;
      const label = t(head.kind === 'branch' ? 'branch' : 'detached');
      return h('span', { title: `${label}: ${head.value}`, style },
        h('svg', {
          width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none',
          stroke: 'currentColor', strokeWidth: 1.35, strokeLinecap: 'round',
          'aria-hidden': true, style: { flex: 'none' },
        }, h('path', { d: 'M4.5 5v6m0 0c0-3.2 7-1.4 7-6' }),
        h('circle', { cx: 4.5, cy: 3.5, r: 1.5 }), h('circle', { cx: 4.5, cy: 12.5, r: 1.5 }),
        h('circle', { cx: 11.5, cy: 3.5, r: 1.5 })),
        h('bdi', { style: textStyle }, head.kind === 'detached' ? `${label} ${head.value}` : head.value));
    }

    function ToolRowEntry({ sessionId, t }) {
      return sessionId ? h(Branch, { key: sessionId, sessionId, t }) : null;
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(namespace, { en: { branch: 'Git branch', detached: 'Detached HEAD' },
          zh: { branch: 'Git 分支', detached: '游离 HEAD' } }));
        ctx.slots.inject(slot, () => ctx.slots.register({ name: slot, id: namespace, order: 10, locale: namespace }, ToolRowEntry));
      },
    };
  },
});
