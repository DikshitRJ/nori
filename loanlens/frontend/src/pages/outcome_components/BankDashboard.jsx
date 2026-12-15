import {useState} from 'react';
import DocumentDetailsDashboard from './DocumentDetailsDashboard';
import {Citations} from './Evidence';

const BankStatementDashboard = ({ data, ...props }) => {
  const [activeView, setActiveView] = useState("transactions");
  const fields = ["creditsCents","balancesCents"];
  return <article className="stack">
    <div className="actions">
      {['transactions','fields'].map(key=><button key={key}
        aria-pressed={activeView===key} onClick={()=>setActiveView(key)}>
        {key==='transactions'?'Monthly observations':'All fields'}</button>)}
    </div>
    {activeView==='fields' ? <DocumentDetailsDashboard data={data} {...props}/> :
      fields.map(key=><div key={key}>
        <h3>{key==='creditsCents'?'Credits':'Balances'} · USD cents</h3>
        {data[key].map((value,i)=><div className="field" key={i}>
          <div className="between"><span>Observation {i+1}</span><b>{value}</b></div>
          <Citations sources={['/documents/bank/'+key+'/'+i]}/>
        </div>)}
      </div>)}
  </article>;
};
export default BankStatementDashboard;
