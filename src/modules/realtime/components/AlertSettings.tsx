import { useId, type ReactNode } from 'react';
import { BellIcon } from '@/shared/icons/animated';
import { Card } from '@/shared/ui/Card';
import { SegmentedControl } from '@/shared/ui/SegmentedControl';
import { Switch } from '@/shared/ui/Switch';
import { resetAlertPrefs, SENSITIVITY, setAlertPrefs, useAlertPrefs, type Sensitivity } from '../lib/alert-prefs';

/** A setting: title and explanation on the left, its control on the right. */
function Pref({ title, about, children, disabled }: { title: string; about: ReactNode; children: ReactNode; disabled?: boolean }) {
  const id = useId();
  return (
    <div className={`pref ${disabled ? 'is-disabled' : ''}`} role="group" aria-labelledby={id}>
      <div className="pref__text">
        <p id={id} className="pref__title">{title}</p>
        <p className="pref__about">{about}</p>
      </div>
      <div className="pref__control">{children}</div>
    </div>
  );
}

/** The Profile page's notification settings: on/off, what counts, how sensitive, and where. */
export function AlertSettings() {
  const prefs = useAlertPrefs();
  const off = !prefs.enabled;
  const nothing = !prefs.highMovement && !prefs.mediumMovement && !prefs.crowding;
  const t = SENSITIVITY[prefs.sensitivity];

  return (
    <Card title="Notifications" subtitle="What the bell tells you about" icon={BellIcon} className="profile__card profile__card--wide">
      <Pref title="Alerts" about={off ? 'Off: no bell and no Alerts page. Every entry and exit is still in the Visitor log.' : 'The bell, its count and the Alerts page.'}>
        <Switch checked={prefs.enabled} onChange={(enabled) => setAlertPrefs({ enabled })} label="Alerts" />
      </Pref>

      <fieldset className="prefs__group" disabled={off}>
        <legend className="prefs__legend">Alert me about</legend>
        <Pref title="High-security movement" about="Anyone entering or leaving a high-security zone." disabled={off}>
          <Switch checked={prefs.highMovement} onChange={(highMovement) => setAlertPrefs({ highMovement })} label="High-security movement" />
        </Pref>
        <Pref title="Medium-security movement" about="Every entry and exit in medium-security zones. Busier." disabled={off}>
          <Switch checked={prefs.mediumMovement} onChange={(mediumMovement) => setAlertPrefs({ mediumMovement })} label="Medium-security movement" />
        </Pref>
        <Pref title="Zones filling up" about="When a zone's headcount climbs fast." disabled={off}>
          <Switch checked={prefs.crowding} onChange={(crowding) => setAlertPrefs({ crowding })} label="Zones filling up" />
        </Pref>
        <Pref
          title="Filling-up sensitivity"
          about={`Warn at ${t.minRise}+ people and ${Math.round((t.minRatio - 1) * 100)}%+ within 10 minutes.`}
          disabled={off || !prefs.crowding}
        >
          <SegmentedControl<Sensitivity>
            label="Filling-up sensitivity"
            size="sm"
            value={prefs.sensitivity}
            onChange={(sensitivity) => setAlertPrefs({ sensitivity })}
            options={(Object.keys(SENSITIVITY) as Sensitivity[]).map((value) => ({ value, label: SENSITIVITY[value].label }))}
          />
        </Pref>
        {nothing && !off && (
          <p className="prefs__warn" role="status">
            Nothing is selected, so the bell will stay quiet.
          </p>
        )}

        <p className="prefs__legend prefs__legend--gap">How they show</p>
        <Pref title="Start with" about="Which sites the bell and Alerts page show first. The bell's count follows it." disabled={off}>
          <SegmentedControl<'site' | 'all'>
            label="Start with"
            size="sm"
            value={prefs.siteOnly ? 'site' : 'all'}
            onChange={(v) => setAlertPrefs({ siteOnly: v === 'site' })}
            options={[
              { value: 'site', label: 'This site' },
              { value: 'all', label: 'All sites' },
            ]}
          />
        </Pref>
        <Pref title="Ring the bell" about="A short swing when new alerts arrive." disabled={off}>
          <Switch checked={prefs.ring} onChange={(ring) => setAlertPrefs({ ring })} label="Ring the bell" />
        </Pref>
      </fieldset>

      <div className="prefs__foot">
        <span className="muted">Saved in this browser.</span>
        <button type="button" className="btn btn--ghost btn--sm" onClick={resetAlertPrefs}>
          Reset to defaults
        </button>
      </div>
    </Card>
  );
}
