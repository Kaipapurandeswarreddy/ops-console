import React from 'react';

const S = ({ children, size = 20, ...props }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    {children}
  </svg>
);

export const IDashboard = (p) => <S {...p}><rect x="3" y="3" width="7.5" height="9" rx="2" /><rect x="13.5" y="3" width="7.5" height="5.5" rx="2" /><rect x="13.5" y="12" width="7.5" height="9" rx="2" /><rect x="3" y="15.5" width="7.5" height="5.5" rx="2" /></S>;
export const IMap = (p) => <S {...p}><path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6 9 4Z" /><path d="M9 4v14M15 6v14" /></S>;
export const IBookings = (p) => <S {...p}><rect x="3.5" y="5" width="17" height="16" rx="2.5" /><path d="M3.5 9.5h17M8 3v4M16 3v4" /><path d="M8 14h3M8 17.5h5" /></S>;
export const IDrivers = (p) => <S {...p}><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="2.6" /><path d="M12 3.5v6M4.2 14.5l5.4-1.8M19.8 14.5l-5.4-1.8" /></S>;
export const IApprovals = (p) => <S {...p}><path d="M12 3 5 5.8v5.4c0 4.4 3 7.6 7 9.3 4-1.7 7-4.9 7-9.3V5.8L12 3Z" /><path d="m9 11.8 2.2 2.2L15.5 9.5" /></S>;
export const IAmbulance = (p) => <S {...p}><path d="M2.5 7.5h11v9h-11z" /><path d="M13.5 10h4l3 3v3.5h-7" /><circle cx="6.5" cy="17.5" r="1.8" /><circle cx="16.5" cy="17.5" r="1.8" /><path d="M7 10.5h3M8.5 9v3" /></S>;
export const IHospital = (p) => <S {...p}><path d="M4 21V6.5L12 3l8 3.5V21" /><path d="M2.5 21h19" /><path d="M12 8v6M9 11h6" /><path d="M9.5 21v-3.5h5V21" /></S>;
export const IOnboarding = (p) => <S {...p}><circle cx="9.5" cy="8" r="3.5" /><path d="M3.5 20c.6-3.4 3-5.2 6-5.2s5.4 1.8 6 5.2" /><path d="M18 6v6M15 9h6" /></S>;
export const IUsers = (p) => <S {...p}><circle cx="9" cy="8.5" r="3.2" /><path d="M3.5 19.5c.5-3 2.7-4.7 5.5-4.7s5 1.7 5.5 4.7" /><path d="M16 5.6a3.2 3.2 0 0 1 0 6M17.5 15c2 .5 3.3 2 3.7 4.5" /></S>;
export const ISos = (p) => <S {...p}><path d="M12 3.5 2.8 19.5h18.4L12 3.5Z" /><path d="M12 10v4M12 17.2v.1" /></S>;
export const IAnalytics = (p) => <S {...p}><path d="M4 4v16h16" /><path d="M8 16v-4M12 16V8M16 16v-6M20 16V5" /></S>;
export const IReferrals = (p) => <S {...p}><rect x="3.5" y="8.5" width="17" height="4" rx="1" /><path d="M5 12.5V20h14v-7.5M12 8.5V20" /><path d="M12 8.5C9 8.5 7 7 7 5.5S9 3 10.5 4 12 8.5 12 8.5Zm0 0c3 0 5-1.5 5-3S15 3 13.5 4 12 8.5 12 8.5Z" /></S>;
export const ICities = (p) => <S {...p}><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.5 2.4 3.8 5.3 3.8 8.5S14.5 18.1 12 20.5C9.5 18.1 8.2 15.2 8.2 12S9.5 5.9 12 3.5Z" /></S>;
export const IFeedback = (p) => <S {...p}><path d="M4 5.5h16v11H9l-5 4v-15Z" /><path d="M8 9.5h8M8 12.5h5" /></S>;
export const IStaff = (p) => <S {...p}><rect x="4" y="4.5" width="16" height="15" rx="2.5" /><circle cx="12" cy="10" r="2.4" /><path d="M8 16.5c.5-1.8 2-2.7 4-2.7s3.5.9 4 2.7M9 4.5V3h6v1.5" /></S>;
export const IAudit = (p) => <S {...p}><path d="M6 3.5h9l4 4V20.5H6z" /><path d="M15 3.5v4h4" /><path d="M9 12h6M9 15.5h6M9 8.5h2" /></S>;
export const ISettings = (p) => <S {...p}><circle cx="12" cy="12" r="3" /><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7" /></S>;
export const ISearch = (p) => <S {...p}><circle cx="11" cy="11" r="6.5" /><path d="m20 20-3.8-3.8" /></S>;
export const IBell = (p) => <S {...p}><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2.5H4.5L6 16Z" /><path d="M10 21a2 2 0 0 0 4 0" /></S>;
export const IPlus = (p) => <S {...p}><path d="M12 5v14M5 12h14" /></S>;
export const IFilter = (p) => <S {...p}><path d="M3.5 5h17l-6.5 8v6l-4 2v-8L3.5 5Z" /></S>;
export const ISort = (p) => <S {...p}><path d="M8 4v16M8 4 5 7M8 4l3 3M16 20V4M16 20l-3-3M16 20l3-3" /></S>;
export const ITrash = (p) => <S {...p}><path d="M4.5 6.5h15M9 6.5V4.5h6v2M6.5 6.5 7.5 20h9l1-13.5" /><path d="M10 10.5v6M14 10.5v6" /></S>;
export const IEdit = (p) => <S {...p}><path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17l-1 4Z" /><path d="m14.5 6.5 3 3" /></S>;
export const ICheck = (p) => <S {...p}><path d="m5 12.5 4.5 4.5L19 7" /></S>;
export const IX = (p) => <S {...p}><path d="M6 6l12 12M18 6 6 18" /></S>;
export const IChevronRight = (p) => <S {...p}><path d="m9 5 7 7-7 7" /></S>;
export const IChevronLeft = (p) => <S {...p}><path d="m15 5-7 7 7 7" /></S>;
export const IChevronDown = (p) => <S {...p}><path d="m5 9 7 7 7-7" /></S>;
export const IMore = (p) => <S {...p}><circle cx="5" cy="12" r="1.3" /><circle cx="12" cy="12" r="1.3" /><circle cx="19" cy="12" r="1.3" /></S>;
export const IDownload = (p) => <S {...p}><path d="M12 4v11M12 15l-4-4M12 15l4-4M4.5 19.5h15" /></S>;
export const IRefresh = (p) => <S {...p}><path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v4h-4" /></S>;
export const IEye = (p) => <S {...p}><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="2.8" /></S>;
export const IEyeOff = (p) => <S {...p}><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61M2 2l20 20" /></S>;
export const IPhone = (p) => <S {...p}><path d="M5 4h4l1.5 4.5L8 10a12 12 0 0 0 6 6l1.5-2.5L20 15v4a1.5 1.5 0 0 1-1.6 1.5C10 20 4 14 3.5 5.6A1.5 1.5 0 0 1 5 4Z" /></S>;
export const ILocate = (p) => <S {...p}><circle cx="12" cy="12" r="3" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" /><circle cx="12" cy="12" r="7.5" /></S>;
export const IClock = (p) => <S {...p}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></S>;
export const IRupee = (p) => <S {...p}><path d="M7 4h10M7 8.5h10M7 4c4 0 6 1.6 6 4.5S11 13 7 13l7 7" /></S>;
export const IStar = (p) => <S {...p}><path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9L12 3.5Z" /></S>;
export const IShield = (p) => <S {...p}><path d="M12 3 5 5.8v5.4c0 4.4 3 7.6 7 9.3 4-1.7 7-4.9 7-9.3V5.8L12 3Z" /></S>;
export const IZap = (p) => <S {...p}><path d="M13 3 5 13.5h6L11 21l8-10.5h-6L13 3Z" /></S>;
export const ITrendUp = (p) => <S {...p}><path d="m3.5 17 5.5-5.5 3.5 3.5L20.5 7" /><path d="M15 7h5.5v5.5" /></S>;
export const ITrendDown = (p) => <S {...p}><path d="m3.5 7 5.5 5.5 3.5-3.5L20.5 17" /><path d="M15 17h5.5v-5.5" /></S>;
export const ISun = (p) => <S {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19" /></S>;
export const IMoon = (p) => <S {...p}><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" /></S>;
export const IVolume = (p) => <S {...p}><path d="M4 9.5v5h3.5L12 19V5L7.5 9.5H4Z" /><path d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" /></S>;
export const IVolumeMute = (p) => <S {...p}><path d="M4 9.5v5h3.5L12 19V5L7.5 9.5H4Z" /><path d="m16 9.5 5 5M21 9.5l-5 5" /></S>;
export const ICommand = (p) => <S {...p}><path d="M9 9V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V9Z" /></S>;
export const IExternal = (p) => <S {...p}><path d="M14 4h6v6M20 4l-9 9M19 14v5.5H4.5V5H10" /></S>;
export const ICopy = (p) => <S {...p}><rect x="8.5" y="8.5" width="12" height="12" rx="2" /><path d="M15.5 8.5v-3a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3" /></S>;
export const IMenu = (p) => <S {...p}><path d="M4 7h16M4 12h16M4 17h16" /></S>;
export const IArrowLeft = (p) => <S {...p}><path d="M20 12H4M4 12l6-6M4 12l6 6" /></S>;
export const IArrowRight = (p) => <S {...p}><path d="M4 12h16M20 12l-6-6M20 12l-6 6" /></S>;
export const ILogout = (p) => <S {...p}><path d="M14 4H6v16h8M10 12h10.5M20.5 12l-3.5-3.5M20.5 12 17 15.5" /></S>;
export const IHeart = (p) => <S {...p}><path d="M12 20s-7.5-4.6-9-9.3C2 7.5 4 5 6.8 5c2 0 3.6 1.2 5.2 3.2C13.6 6.2 15.2 5 17.2 5 20 5 22 7.5 21 10.7 19.5 15.4 12 20 12 20Z" /></S>;
export const IActivity = (p) => <S {...p}><path d="M3 12h4l2.5-7 5 14 2.5-7h4" /></S>;
export const ILayers = (p) => <S {...p}><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3.5 12.5 8.5 4.7 8.5-4.7M3.5 16.5 12 21.2l8.5-4.7" /></S>;
export const IGrid = (p) => <S {...p}><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></S>;
export const IRoute = (p) => <S {...p}><circle cx="6" cy="6" r="2.5" /><circle cx="18" cy="18" r="2.5" /><path d="M8.5 6H15a3 3 0 0 1 0 6H9a3 3 0 0 0 0 6h6.5" /></S>;
export const IWallet = (p) => <S {...p}><rect x="3" y="6" width="18" height="13" rx="2.5" /><path d="M3 10h18M16 14.5h2" /></S>;
export const IFlag = (p) => <S {...p}><path d="M5 21V4M5 4c4-2 7 2 14 0v9c-7 2-10-2-14 0" /></S>;