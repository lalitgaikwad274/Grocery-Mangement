/**
 * Shared currency and transaction formatting utilities.
 */

export const formatRupeeAmount = value => {
  const num = Number(value) || 0;
  const hasDecimals = Math.abs(num % 1) > 0.001;
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  });
};

export const formatBillTimestamp = (timestamp, { todayLabel = 'Today', yesterdayLabel = 'Yesterday' } = {}) => {
  if (!timestamp) {
    return '';
  }
  const billDate = new Date(timestamp);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
  const startOfBillDay = new Date(
    billDate.getFullYear(),
    billDate.getMonth(),
    billDate.getDate()
  ).getTime();

  let dayLabel;
  if (startOfBillDay === startOfToday) {
    dayLabel = todayLabel;
  } else if (startOfBillDay === startOfYesterday) {
    dayLabel = yesterdayLabel;
  } else {
    dayLabel = billDate.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
    });
  }

  const timeLabel = billDate.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  return `${dayLabel}, ${timeLabel}`;
};

export const getPaymentMethodVariant = method => {
  const clean = (method || 'cash').toLowerCase();
  if (clean === 'card') {
    return 'blue';
  }
  if (clean === 'other' || clean === 'credit') {
    return 'amber';
  }
  return 'green';
};

export const getBillStatusMeta = status => {
  const clean = (status || 'paid').toLowerCase();
  if (clean === 'cancelled') {
    return { variant: 'danger', labelKey: 'home.statusCancelled' };
  }
  if (clean === 'pending') {
    return { variant: 'amber', labelKey: 'home.statusPending' };
  }
  return { variant: 'green', labelKey: 'home.statusPaid' };
};

