export default function Navbar({mode}) {
  return <>
    <a href="#review" className="skip">Skip to case</a>
    <header><div className="wrap header-inner">
      <div className="brand">Nori <a href="/">Bank review</a> <a href="/creditmatch/">CreditMatch</a></div>
      <span className="mode">{mode}</span>
    </div></header>
  </>;
}
