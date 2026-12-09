/** Product footer: copyright and app version (version comes from the workspace package.json). */
export function AppFooter({ appName, version, copyright, className = '' }: {
  appName: string; version: string; copyright: string; className?: string;
}): React.ReactElement {
  return (
    <footer className={`px-6 py-4 text-small text-hub-slate-400 ${className}`}>
      <p>
        {copyright} · {appName} · <span data-testid="app-version">{version}</span>
      </p>
    </footer>
  );
}
