import {useMemo} from 'react';
import {Citations} from './Evidence';

const HUMAN_LABEL_OVERRIDES = {
  subject: "Subject ID",
};

const humanize = (value) => {
  if (!value) {
    return "";
  }
  if (Object.hasOwn(HUMAN_LABEL_OVERRIDES,value)) {
    return HUMAN_LABEL_OVERRIDES[value];
  }
  return value
    .toString().replace(/([a-z])([A-Z])/g,"$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

const formatValue = (value) => {
  if (value === null || value === undefined || value === "") {
    return "Not available";
  }
  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }
  if (typeof value === "number") {
    const isInt = Number.isInteger(value);
    return value.toLocaleString(undefined, {
      minimumFractionDigits: isInt ? 0 : 2,
      maximumFractionDigits: isInt ? 0 : 2,
    });
  }
  if (Array.isArray(value)) {
    return value.length
      ? value.map((item) => formatValue(item)).join(", ")
      : "Not available";
  }
  if (typeof value === "object") {
    return Object.entries(value)
      .map(([key, val]) => `${humanize(key)}: ${formatValue(val)}`)
      .join("\n");
  }

  return value;
};

const buildSections = (data) => {
  if (!data || typeof data !== "object") {
    return [];
  }

  const overview = [];
  const sections = [];

  Object.entries(data).forEach(([key, value]) => {
    if (value === null || value === undefined || value === "") {
      return;
    }

    if (Array.isArray(value)) {
      if (value.length === 0) {
        return;
      }
      const hasNestedObjects = value.some(
        (item) => item && typeof item === "object" && !Array.isArray(item)
      );
      if (!hasNestedObjects) {
        sections.push({
          key,
          title: humanize(key),
          entries: [
            {
              key,
              label: "Values",
              value: formatValue(value),
              type: "text",
            },
          ],
        });
      } else {
        sections.push({
          key,
          title: humanize(key),
          entries: value.map((item, index) => ({
            key: `${key}-${index}`,
            label: `${humanize(key)} ${index + 1}`,
            value: formatValue(item),
            type: "multiline",
          })),
        });
      }
      return;
    }

    if (typeof value === "object") {
      const nestedEntries = Object.entries(value)
        .filter(
          ([, nestedValue]) =>
            nestedValue !== null &&
            nestedValue !== undefined &&
            nestedValue !== ""
        )
        .map(([nestedKey, nestedValue]) => ({
          key: `${key}-${nestedKey}`,
          label: humanize(nestedKey),
          value: formatValue(nestedValue),
        }));

      if (nestedEntries.length > 0) {
        sections.push({
          key,
          title: humanize(key),
          entries: nestedEntries,
        });
      }
      return;
    }

    overview.push({
      key,
      label: humanize(key),
      value: formatValue(value),
    });
  });

  const orderedSections = [];
  if (overview.length > 0) {
    orderedSections.push({
      key: "overview",
      title: "Overview",
      entries: overview,
    });
  }
  orderedSections.push(...sections);
  return orderedSections;
};

const DocumentDetailsDashboard = ({
  data = {},
  summary,
  documentKey,
  title,
}) => {
  const sections = useMemo(() => buildSections(data), [data]);

  return <article className="stack">
    <h3>{title}</h3>
    {summary && <p className="muted">{summary}</p>}
    {sections.map(section => <div key={section.key}>
      {section.entries.map(entry => <div key={entry.key} className="field">
        <div className="between"><span>{section.key==='overview'?entry.label:section.title}</span>
          <b>{entry.value}</b></div>
        <Citations sources={['/documents/'+documentKey+'/'+entry.key]}/>
      </div>)}
    </div>)}
  </article>;
};
export default DocumentDetailsDashboard;
