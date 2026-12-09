export interface HotelGuest {
  id: string;
  contactId: string;
  preferences: string | null;
}

export interface HotelRoom {
  id: string;
  label: string;
  roomType: string;
  notes: string | null;
}

export interface HotelReservation {
  id: string;
  title: string;
  guestId: string;
  status: 'request' | 'pending' | 'confirmed' | 'cancelled';
  companyAccountId: string | null;
  agencyAccountId: string | null;
  roomId: string | null;
  requestedRoomType: string | null;
  checkIn: string | null;
  checkOut: string | null;
  preferences: string | null;
  quoteNotes: string | null;
  notes: string | null;
  pricingMode: 'manual' | 'nightly' | null;
  currency: string | null;
  nightlyRateMinor: string | null;
  totalMinor: string | null;
}

export interface HotelOptions {
  guests: { id: string; contactName: string }[];
  accounts: { id: string; name: string }[];
  rooms: { id: string; label: string; roomType: string }[];
}
