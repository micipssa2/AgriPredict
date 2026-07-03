/**
 * FormField — champ de formulaire avec label, hint, suffix, validation visuelle.
 * Supporte type=text, number, select.
 */
export default function FormField({
  label, type = 'text', value, onChange, options = [],
  required, min, max, integer, suffix, hint, placeholder,
  disabled,
}) {
  return (
    <div>
      <label className="label">
        {label}
        {required && <span className="text-terra-600 ml-0.5">*</span>}
      </label>

      {type === 'select' ? (
        <select className="input" value={value ?? ''} disabled={disabled}
                onChange={(e) => onChange(e.target.value)} required={required}>
          {options.map((o) => {
            const isObj = typeof o === 'object'
            const val = isObj ? o.value : o
            const lbl = isObj ? o.label : o
            return <option key={val} value={val}>{lbl}</option>
          })}
        </select>
      ) : (
        <div className="relative">
          <input
            type={type === 'number' ? 'number' : 'text'}
            className={`input ${suffix ? 'pr-12' : ''}`}
            value={value ?? ''}
            onChange={(e) => {
              const v = e.target.value
              if (type === 'number' && v !== '') {
                const n = integer ? parseInt(v, 10) : parseFloat(v)
                onChange(isNaN(n) ? '' : n)
              } else onChange(v)
            }}
            min={min} max={max}
            step={integer ? 1 : 'any'}
            placeholder={placeholder}
            required={required}
            disabled={disabled}
          />
          {suffix && (
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-ink-500">
              {suffix}
            </span>
          )}
        </div>
      )}

      {hint && <p className="text-xs text-ink-500 mt-1">{hint}</p>}
    </div>
  )
}
