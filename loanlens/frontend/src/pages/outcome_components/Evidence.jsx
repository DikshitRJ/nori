import { useContext } from 'react';
import { userContext } from '../../context/userContext';

export function Citations({sources}) {
  const {finalVerdict, source} = useContext(userContext);
  return <div className="citations">
    {sources.map(path=>{
      const loc = finalVerdict.evidence.locations[path];
      if (!loc) return <small key={path}>Location unavailable · {path}</small>;
      return <details key={path}>
        <summary>{path}</summary>
        <small>Line {loc.line} · Column {loc.column}</small>
        <pre>{source.slice(loc.start,loc.end)}</pre>
      </details>;
    })}
  </div>;
}

export function Indicator({item}) {
  const {label, value, unit, sources, formula} = item;
  return <article className="field">
    <div className="between"><b>{label}</b>
      <strong>{value === null ? 'Undefined' : value+' '+unit}</strong></div>
    <p className="muted">{formula}</p><Citations sources={sources}/>
  </article>;
}
