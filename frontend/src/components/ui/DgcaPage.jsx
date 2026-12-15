export default function DgcaPage({
  error,
  scenario,
  onScenarioChange,
  delayHours,
  onDelayHoursChange,
  guidance,
}) {
  return (
    <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-5">
      {error && <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="sf-field-group">
          <span className="sf-field-label">Disruption type</span>
          <select
            value={scenario}
            onChange={(event) => onScenarioChange(event.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-semibold bg-white"
          >
            <option value="delay">Flight Delay</option>
            <option value="cancellation">Flight Cancellation</option>
            <option value="denied_boarding">Denied Boarding (Overbooking)</option>
          </select>
        </label>
        <label className="sf-field-group">
          <span className="sf-field-label">Delay (hours)</span>
          <input
            type="number"
            min={0}
            max={48}
            step={0.5}
            value={delayHours}
            onChange={(event) => onDelayHoursChange(Number(event.target.value))}
            className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-semibold"
          />
        </label>
      </div>
      {guidance && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
            <h3 className="font-extrabold mb-2">Passenger Rights - {guidance.scenario}</h3>
            <ul className="list-disc pl-5 space-y-1.5 text-sm">
              {(guidance.passenger_rights || []).map((right, index) => <li key={index}>{right}</li>)}
            </ul>
          </div>
          <div className="p-4 rounded-2xl bg-sky-50 border border-sky-200">
            <h3 className="font-extrabold mb-2">Action Steps</h3>
            <ol className="list-decimal pl-5 space-y-1.5 text-sm">
              {(guidance.action_steps || []).map((step, index) => <li key={index}>{step}</li>)}
            </ol>
          </div>
          <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 p-3 rounded-2xl">
            {guidance.disclaimer}
          </p>
        </div>
      )}
    </div>
  );
}
