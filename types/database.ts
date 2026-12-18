export type RoomStatus = 'waiting' | 'active' | 'ended';
export type Room = { id: string; status: RoomStatus; created_at: string; last_active_at: string; expires_at: string };
