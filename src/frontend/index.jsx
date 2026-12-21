// Supply Board: Forge UI Kit global page in Jira.
//
// UI Kit only renders components from @forge/react (no <div>, no <table>).
// All data comes from backend resolvers via invoke(), because Forge storage
// has no client-side API.

import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Button, ButtonGroup, DynamicTable, EmptyState, Heading, Inline, Label, Link,
  LoadingButton, Lozenge, SectionMessage, Select, Spinner, Stack, Tab, TabList, TabPanel, Tabs,
  Text, Textfield,
} from '@forge/react';
import { invoke } from '@forge/bridge';

// Lozenge colours per status (UI Kit "appearance" values).
const STATUS_APPEARANCE = { critical: 'removed', warning: 'moved', ok: 'success', unknown: 'default' };
const STATUS_LABEL = { critical: 'Critical', warning: 'Warning', ok: 'OK', unknown: 'No data' };

/** "7.6h", "3.2 days", or a dash when there's nothing to project. */
function formatHours(row) {
  if (row.noUsage) return 'No usage';
  if (row.hoursToRunOut == null) return '—';
  if (row.hoursToRunOut < 48) return `${row.hoursToRunOut.toFixed(1)} h`;
  return `${(row.hoursToRunOut / 24).toFixed(1)} days`;
}

function formatTime(ts) {
  if (!ts) return '—';
  return new Date(ts).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

const TABLE_HEAD = {
  cells: [
    { key: 'site', content: 'Site' },
    { key: 'item', content: 'Item' },
    { key: 'count', content: 'Last count' },
    { key: 'usage', content: 'Avg daily use (7d)' },
    { key: 'runout', content: 'Projected run-out' },
    { key: 'status', content: 'Status' },
    { key: 'logged', content: 'Last logged' },
    { key: 'request', content: 'Resupply request' },
  ],
};

/** Link to the JSM request when we have a URL, otherwise just the key. */
function RequestCell({ request }) {
  if (!request) return <Text>—</Text>;
  return request.url ? <Link href={request.url} openNewTab>{request.issueKey}</Link> : <Text>{request.issueKey}</Text>;
}

function toTableRows(rows) {
  return rows.map((r) => ({
    key: `${r.siteId}:${r.itemId}`,
    cells: [
      { key: 'site', content: `${r.siteName} (${r.siteId})` },
      { key: 'item', content: r.itemName },
      { key: 'count', content: r.count == null ? '—' : `${r.count} ${r.unit}` },
      { key: 'usage', content: r.dailyUsage == null ? '—' : `${r.dailyUsage.toFixed(1)} / day` },
      { key: 'runout', content: formatHours(r) },
      {
        key: 'status',
        content: <Lozenge appearance={STATUS_APPEARANCE[r.status]}>{STATUS_LABEL[r.status]}</Lozenge>,
      },
      { key: 'logged', content: formatTime(r.lastLoggedAt) },
      { key: 'request', content: <RequestCell request={r.request} /> },
    ],
  }));
}

/** The "log a count" form at the top of the page. */
function LogCountForm({ config, onLogged }) {
  const [site, setSite] = useState(null);
  const [item, setItem] = useState(null);
  const [count, setCount] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  const siteOptions = config.sites.map((s) => ({ label: `${s.name} (${s.id})`, value: s.id }));
  const itemOptions = config.items.map((i) => ({ label: `${i.name} — ${i.unit}`, value: i.id }));

  const submit = async () => {
    if (!site || !item || count === '') {
      setMessage({ type: 'warning', text: 'Choose a site and an item, and enter a count.' });
      return;
    }
    setSaving(true);
    setMessage(null);
    const res = await invoke('logCount', { siteId: site.value, itemId: item.value, count });
    setSaving(false);
    if (res?.error) {
      setMessage({ type: 'error', text: res.error });
    } else {
      setMessage({ type: 'success', text: `Logged ${count} for ${item.label} at ${site.label}.` });
      setCount('');
      onLogged();
    }
  };

  return (
    <Stack space="space.100">
      <Heading size="medium">Log a stock count</Heading>
      <Inline space="space.200" alignBlock="end" shouldWrap>
        <Box xcss={{ width: '260px' }}>
          <Label labelFor="site">Site</Label>
          <Select inputId="site" options={siteOptions} value={site} onChange={setSite} placeholder="Choose site" />
        </Box>
        <Box xcss={{ width: '260px' }}>
          <Label labelFor="item">Item</Label>
          <Select inputId="item" options={itemOptions} value={item} onChange={setItem} placeholder="Choose item" />
        </Box>
        <Box xcss={{ width: '120px' }}>
          <Label labelFor="count">Count</Label>
          <Textfield id="count" type="number" min={0} value={count} onChange={(e) => setCount(e.target.value)} />
        </Box>
        <LoadingButton appearance="primary" isLoading={saving} onClick={submit}>
          Log count
        </LoadingButton>
      </Inline>
      {message && (
        <SectionMessage appearance={message.type}>
          <Text>{message.text}</Text>
        </SectionMessage>
      )}
    </Stack>
  );
}

/** Human summary of one check run (button or hourly trigger). */
function CheckResult({ result }) {
  const opened = result.requestsOpened || [];
  const skipped = result.requestsSkipped || [];
  const errors = result.errors || [];
  const appearance = errors.length ? 'error' : opened.length || result.critical.length ? 'warning' : 'success';
  return (
    <SectionMessage appearance={appearance} title={`Check ran at ${formatTime(result.ranAt)} (${result.source})`}>
      <Stack space="space.050">
        <Text>
          {result.critical.length
            ? `${result.critical.length} critical: ` +
              result.critical
                .map((c) => `${c.siteId} ${c.itemId} (${c.hoursToRunOut?.toFixed(1)} h, need ${c.quantityNeeded})`)
                .join('; ')
            : 'No critical items.'}
        </Text>
        {opened.map((o) => (
          <Text key={o.issueKey}>
            {`Opened ${o.issueKey} for ${o.siteId} ${o.itemId}` +
              (o.via === 'jira-fallback' ? ' (as a plain Jira issue: JSM refused the app identity)' : '') +
              (o.graph?.published ? '; resupply brief added to Teamwork Graph.' : `; graph: ${o.graph?.reason || 'not published'}`)}
          </Text>
        ))}
        {skipped.map((s) => (
          <Text key={s.issueKey}>{`${s.siteId} ${s.itemId}: ${s.issueKey} is still open, no duplicate opened.`}</Text>
        ))}
        {errors.map((e) => (
          <Text key={`${e.siteId}:${e.itemId}`}>{`${e.siteId} ${e.itemId}: ${e.error}`}</Text>
        ))}
        {result.note && <Text>{result.note}</Text>}
      </Stack>
    </SectionMessage>
  );
}

/** Board tab: summary, demo controls, check result, the table. */
function BoardTab({ config }) {
  const [board, setBoard] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null); // 'check' | 'seed' | null
  const [checkResult, setCheckResult] = useState(null);

  const refresh = useCallback(async () => {
    try {
      const res = await invoke('getBoard');
      if (res?.error) setError(res.error);
      else {
        setError(null);
        setBoard(res);
      }
    } catch (err) {
      setError(`Could not reach the server: ${err?.message || err}`);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const runCheck = async () => {
    setBusy('check');
    // try/finally so a failed invoke() can never leave the button stuck
    // in its loading state.
    try {
      const res = await invoke('runCheck');
      if (res?.error) setError(res.error);
      else setCheckResult(res);
    } catch (err) {
      setError(`Could not reach the server: ${err?.message || err}`);
    } finally {
      setBusy(null);
    }
    refresh();
  };

  const resetDemo = async () => {
    setBusy('seed');
    try {
      const res = await invoke('resetDemoData');
      if (res?.error) setError(res.error);
      setCheckResult(null);
    } catch (err) {
      setError(`Could not reach the server: ${err?.message || err}`);
    } finally {
      setBusy(null);
    }
    refresh();
  };

  if (!board) {
    // A transport-level failure on first load leaves `board` null; show the
    // error instead of spinning forever.
    return error ? (
      <SectionMessage appearance="error" title="Something went wrong">
        <Text>{error}</Text>
      </SectionMessage>
    ) : (
      <Spinner label="Loading Supply Board" />
    );
  }

  const hasData = board.rows.some((r) => r.count != null);
  const { summary } = board;

  return (
    <Stack space="space.300">
      {error && (
        <SectionMessage appearance="error" title="Something went wrong">
          <Text>{error}</Text>
        </SectionMessage>
      )}

      {!board.jsmConfigured && (
        <SectionMessage appearance="information" title="Resupply requests are off">
          <Text>
            {config.isAdmin
              ? 'Choose a service desk and request type on the Settings tab to open JSM requests automatically.'
              : 'A Jira administrator needs to choose a service desk on the Settings tab.'}
          </Text>
        </SectionMessage>
      )}

      <LogCountForm config={config} onLogged={refresh} />

      <Inline space="space.200" alignBlock="center" shouldWrap>
        <Lozenge appearance="removed">{`${summary.critical} critical`}</Lozenge>
        <Lozenge appearance="moved">{`${summary.warning} warning`}</Lozenge>
        <Lozenge appearance="success">{`${summary.ok} ok`}</Lozenge>
        {summary.unknown > 0 && <Lozenge>{`${summary.unknown} no data`}</Lozenge>}
        <ButtonGroup>
          <LoadingButton isLoading={busy === 'check'} onClick={runCheck}>
            Run check now
          </LoadingButton>
          {config.isAdmin && (
            <LoadingButton appearance="subtle" isLoading={busy === 'seed'} onClick={resetDemo}>
              Reset demo data
            </LoadingButton>
          )}
          <Button appearance="subtle" onClick={refresh}>
            Refresh
          </Button>
        </ButtonGroup>
      </Inline>

      {checkResult && <CheckResult result={checkResult} />}

      {hasData ? (
        <DynamicTable head={TABLE_HEAD} rows={toTableRows(board.rows)} />
      ) : (
        <EmptyState
          header="No stock counts yet"
          description={
            config.isAdmin
              ? 'Log a count above, or load 14 days of synthetic data to see the projections.'
              : 'Log a count above to start tracking.'
          }
          primaryAction={
            config.isAdmin ? (
              <LoadingButton appearance="primary" isLoading={busy === 'seed'} onClick={resetDemo}>
                Load demo data
              </LoadingButton>
            ) : undefined
          }
        />
      )}

      {board.lastCheck && !checkResult && (
        <Text>{`Last check: ${formatTime(board.lastCheck.ranAt)} (${board.lastCheck.source})`}</Text>
      )}
      <Text>
        {`Teamwork Graph: ${board.graphConnected ? 'connected' : 'not connected (enable the Supply Board connector under Connected apps)'}`}
      </Text>
    </Stack>
  );
}

/** Settings tab (Jira admins): JSM target and protocol page per item. */
function SettingsTab({ config }) {
  const [loaded, setLoaded] = useState(false);
  const [desks, setDesks] = useState([]);
  const [types, setTypes] = useState([]);
  const [desk, setDesk] = useState(null);
  const [type, setType] = useState(null);
  const [protocols, setProtocols] = useState({});
  const [connection, setConnection] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  const loadTypes = async (serviceDeskId) => {
    const res = await invoke('listRequestTypes', { serviceDeskId });
    if (res?.error) setMessage({ type: 'error', text: res.error });
    else setTypes(res.types);
    return res.types || [];
  };

  useEffect(() => {
    (async () => {
      // try/finally so a transport-level failure shows a message instead of
      // leaving the settings spinner up forever (finally always sets loaded).
      try {
        const [s, d] = await Promise.all([invoke('getSettings'), invoke('listServiceDesks')]);
        if (s?.error || d?.error) setMessage({ type: 'error', text: s?.error || d?.error });
        const settings = s?.settings || {};
        const deskList = d?.desks || [];
        setDesks(deskList);
        setProtocols(settings.protocols || {});
        setConnection(s?.connection || null);
        const current = deskList.find((x) => x.id === settings.serviceDeskId);
        if (current) {
          setDesk({ label: `${current.projectName} (${current.projectKey})`, value: current.id });
          const t = (await loadTypes(current.id)).find((x) => x.id === settings.requestTypeId);
          if (t) setType({ label: t.name, value: t.id, issueTypeId: t.issueTypeId });
        }
      } catch (err) {
        setMessage({ type: 'error', text: `Could not reach the server: ${err?.message || err}` });
      } finally {
        setLoaded(true);
      }
    })();
  }, []);

  const save = async () => {
    setSaving(true);
    setMessage(null);
    const res = await invoke('saveSettings', {
      serviceDeskId: desk?.value || null,
      requestTypeId: type?.value || null,
      issueTypeId: type?.issueTypeId || null,
      protocols,
    });
    setSaving(false);
    setMessage(res?.error ? { type: 'error', text: res.error } : { type: 'success', text: 'Settings saved.' });
  };

  if (!loaded) return <Spinner label="Loading settings" />;

  return (
    <Stack space="space.300">
      <Heading size="medium">Resupply requests (Jira Service Management)</Heading>
      <Inline space="space.200" shouldWrap>
        <Box xcss={{ width: '320px' }}>
          <Label labelFor="desk">Service desk</Label>
          <Select
            inputId="desk"
            options={desks.map((d) => ({ label: `${d.projectName} (${d.projectKey})`, value: d.id }))}
            value={desk}
            onChange={(v) => {
              setDesk(v);
              setType(null);
              setTypes([]);
              if (v) loadTypes(v.value);
            }}
            placeholder={desks.length ? 'Choose service desk' : 'No service desks found'}
          />
        </Box>
        <Box xcss={{ width: '320px' }}>
          <Label labelFor="type">Request type</Label>
          <Select
            inputId="type"
            options={types.map((t) => ({ label: t.name, value: t.id, issueTypeId: t.issueTypeId }))}
            value={type}
            onChange={setType}
            placeholder={desk ? 'Choose request type, e.g. "Resupply request"' : 'Choose a service desk first'}
          />
        </Box>
      </Inline>

      <Heading size="medium">Handling protocol pages (Confluence)</Heading>
      <Text>Paste the https:// link to each item's handling protocol. It is added to requests and resupply briefs.</Text>
      <Stack space="space.100">
        {config.items.map((item) => (
          <Box key={item.id} xcss={{ maxWidth: '660px' }}>
            <Label labelFor={`protocol-${item.id}`}>{item.name}</Label>
            <Textfield
              id={`protocol-${item.id}`}
              value={protocols[item.id] || ''}
              placeholder="https://your-site.atlassian.net/wiki/spaces/..."
              onChange={(e) => setProtocols({ ...protocols, [item.id]: e.target.value })}
            />
          </Box>
        ))}
      </Stack>

      <Heading size="medium">Teamwork Graph</Heading>
      <Text>
        {connection
          ? `Connected (${connection.name || connection.connectionId}). Each new request adds a resupply brief linked to the JSM work item.`
          : 'Not connected. In Jira, go to Settings > Apps > Connected apps (or the Teamwork Graph connectors page) and enable the Supply Board connector.'}
      </Text>

      <Inline>
        <LoadingButton appearance="primary" isLoading={saving} onClick={save}>
          Save settings
        </LoadingButton>
      </Inline>
      {message && (
        <SectionMessage appearance={message.type}>
          <Text>{message.text}</Text>
        </SectionMessage>
      )}
    </Stack>
  );
}

const App = () => {
  const [config, setConfig] = useState(null);

  useEffect(() => {
    // A transport-level invoke() failure would otherwise reject silently and
    // leave the spinner up forever; surface it as a config error instead.
    invoke('getConfig')
      .then(setConfig)
      .catch((err) => setConfig({ error: `Could not reach the server: ${err?.message || err}` }));
  }, []);

  if (!config) return <Spinner label="Loading Supply Board" />;
  if (config.error) {
    return (
      <SectionMessage appearance="error" title="Could not load the Supply Board">
        <Text>{config.error}</Text>
      </SectionMessage>
    );
  }

  return (
    <Stack space="space.200">
      <Heading size="large">Supply Board</Heading>
      <Text>
        Synthetic demo data only. Stock counts from three field sites, projected run-out, and automatic resupply
        requests.
      </Text>
      {config.isAdmin ? (
        <Tabs id="supply-board-tabs">
          <TabList>
            <Tab>Board</Tab>
            <Tab>Settings</Tab>
          </TabList>
          <TabPanel>
            <Box paddingBlock="space.200">
              <BoardTab config={config} />
            </Box>
          </TabPanel>
          <TabPanel>
            <Box paddingBlock="space.200">
              <SettingsTab config={config} />
            </Box>
          </TabPanel>
        </Tabs>
      ) : (
        <BoardTab config={config} />
      )}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
