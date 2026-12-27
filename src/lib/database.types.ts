export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      availability_windows: {
        Row: {
          id: string;
          starts_at: string;
          ends_at: string;
          location: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          starts_at: string;
          ends_at: string;
          location?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          starts_at?: string;
          ends_at?: string;
          location?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      appointments: {
        Row: {
          id: string;
          window_id: string;
          starts_at: string;
          ends_at: string;
          service: string;
          price_eur: number;
          customer_name: string;
          customer_phone: string | null;
          location: string | null;
          status: "confirmed" | "cancelled";
          created_at: string;
        };
        Insert: {
          id?: string;
          window_id: string;
          starts_at: string;
          ends_at: string;
          service: string;
          price_eur: number;
          customer_name: string;
          customer_phone?: string | null;
          location?: string | null;
          status?: "confirmed" | "cancelled";
          created_at?: string;
        };
        Update: {
          id?: string;
          window_id?: string;
          starts_at?: string;
          ends_at?: string;
          service?: string;
          price_eur?: number;
          customer_name?: string;
          customer_phone?: string | null;
          location?: string | null;
          status?: "confirmed" | "cancelled";
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "appointments_window_id_fkey";
            columns: ["window_id"];
            isOneToOne: false;
            referencedRelation: "availability_windows";
            referencedColumns: ["id"];
          },
        ];
      };
      owners: {
        Row: { user_id: string };
        Insert: { user_id: string };
        Update: { user_id?: string };
        Relationships: [];
      };
      calendar_feed_tokens: {
        Row: {
          user_id: string;
          token: string;
          created_at: string;
        };
        Insert: {
          user_id: string;
          token: string;
          created_at?: string;
        };
        Update: {
          user_id?: string;
          token?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      barber_locations: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          address: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          address: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          address?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      barber_services: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          price_eur: number;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          price_eur: number;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          price_eur?: number;
          is_active?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      is_owner: { Args: Record<string, never>; Returns: boolean };
      get_available_starts: {
        Args: { p_service: string };
        Returns: { window_id: string; starts_at: string }[];
      };
      book_appointment: {
        Args: {
          p_window_id: string;
          p_starts_at: string;
          p_service: string;
          p_customer_name: string;
        };
        Returns: string;
      };
      get_calendar_feed_token: {
        Args: Record<string, never>;
        Returns: string | null;
      };
      set_calendar_feed_token: {
        Args: { p_token: string };
        Returns: undefined;
      };
      delete_availability_window: {
        Args: { p_window_id: string };
        Returns: undefined;
      };
      get_public_appointment_calendar_event: {
        Args: { p_appointment_id: string };
        Returns: {
          id: string;
          starts_at: string;
          ends_at: string;
          customer_name: string;
          service: string;
          price_eur: number;
          location: string | null;
        }[];
      };
      get_calendar_feed_events: {
        Args: { p_token: string };
        Returns: {
          id: string;
          starts_at: string;
          ends_at: string;
          customer_name: string;
          service: string;
          location: string | null;
        }[];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
