import { useMemo, useState } from "react";
import {Citations, Indicator} from "./Evidence";

const ChatBox = ({report, evidence, title = "Case lookup", placeholder = "Search income, score, subject…" }) => {
  const [inputValue, setInputValue] = useState("");
  const matches = useMemo(() => {
    const trimmed = inputValue.trim().toLowerCase();
    const match = term => term.toLowerCase().includes(trimmed);
    return {
      items: report.indicators.filter(item=>match([item.id,item.label,item.formula,...item.sources].join(" "))),
      fields: trimmed ? Object.keys(evidence.locations).filter(match) : [],
    };
  }, [inputValue,report,evidence]);
  return <section className="card pad stack">
    <h2>{title}</h2>
    <input type="search" aria-label="Search indicators and source paths" value={inputValue}
      onChange={event=>setInputValue(event.target.value)} placeholder={placeholder}/>
    <p className="muted" role="status">{matches.items.length} indicators
      {inputValue.trim() ? ' · '+matches.fields.length+' source paths' : ' · Select any path to inspect the raw value.'}</p>
    <Citations sources={matches.fields}/>
    <div>{matches.items.map(item=><Indicator item={item} key={item.id}/>)}</div>
  </section>;
};
export default ChatBox;
