import React from 'react';

type Props = {
  sectionLabel: string;
  title: string;
  description: string;
  action?: React.ReactNode;
};

const CampusLinkScreenHeading: React.FC<Props> = ({
  sectionLabel,
  title,
  description,
  action,
}) => (
  <div className="campuslink-screen-heading mb-5 flex items-start justify-between gap-3">
    <div className="min-w-0">
      <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#69766F]">{sectionLabel}</p>
      <h1 className="mt-1 text-[25px] font-extrabold tracking-[-.04em] text-[#151B17]">{title}</h1>
      <p className="mt-2 max-w-xl text-xs leading-5 text-[#69766F]">{description}</p>
    </div>
    {action && <div className="shrink-0">{action}</div>}
  </div>
);

export default CampusLinkScreenHeading;
