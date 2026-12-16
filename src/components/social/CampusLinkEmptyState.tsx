import React from 'react';

type Props = {
  icon: React.ElementType;
  title: string;
  description: string;
  action?: React.ReactNode;
};

const CampusLinkEmptyState: React.FC<Props> = ({ icon: Icon, title, description, action }) => (
  <div role="status" aria-live="polite" className="campuslink-empty-state rounded-xl border border-dashed border-[#D7E6DB] bg-white px-6 py-12 text-center">
    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E7F2EB] text-[#087F5B]">
      <Icon size={22} aria-hidden="true"/>
    </div>
    <h2 className="mt-4 text-sm font-bold text-[#202522]">{title}</h2>
    <p className="mx-auto mt-2 max-w-sm text-xs leading-5 text-[#69766F]">{description}</p>
    {action && <div className="mt-4 flex justify-center">{action}</div>}
  </div>
);

export default CampusLinkEmptyState;
