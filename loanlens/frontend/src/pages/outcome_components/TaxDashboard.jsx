import DocumentDetailsDashboard from './DocumentDetailsDashboard';
import { Indicator } from './Evidence';

const TaxReturnDashboard = ({indicators,...props}) => <>
  <DocumentDetailsDashboard {...props} summary="Annual amounts in USD cents."/>
  {indicators.filter(item=>item.sources.some(path=>path.startsWith('/documents/tax/')))
    .map(item=><Indicator key={item.id} item={item}/>)}
</>;
export default TaxReturnDashboard;
