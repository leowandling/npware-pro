export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      admin_global_settings: {
        Row: {
          default_call_end_time: string
          default_rules_json: NonNullable<Json>
          id: string
          known_venue_employer_prefixes: string[]
          org_id: string
          strip_venue_prefixes: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          default_call_end_time?: string
          default_rules_json?: NonNullable<Json>
          id?: string
          known_venue_employer_prefixes?: string[]
          org_id?: string
          strip_venue_prefixes?: boolean
          updated_at?: string
        }
        Update: {
          default_call_end_time?: string
          default_rules_json?: NonNullable<Json>
          id?: string
          known_venue_employer_prefixes?: string[]
          org_id?: string
          strip_venue_prefixes?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          action: string
          changed_by: string | null
          changed_by_role: string | null
          created_at: string
          device_metadata: Json | null
          id: string
          new_values: Json | null
          old_values: Json | null
          record_id: string
          table_name: string
        }
        ComputedFields: never
        Insert: {
          action: string
          changed_by?: string | null
          changed_by_role?: string | null
          created_at?: string
          device_metadata?: Json | null
          id?: string
          new_values?: Json | null
          old_values?: Json | null
          record_id: string
          table_name: string
        }
        Update: {
          action?: string
          changed_by?: string | null
          changed_by_role?: string | null
          created_at?: string
          device_metadata?: Json | null
          id?: string
          new_values?: Json | null
          old_values?: Json | null
          record_id?: string
          table_name?: string
        }
        Relationships: []
      }
      call_acknowledgments: {
        Row: {
          ack_type: string
          acknowledged_at: string
          assignment_id: string
          crew_id: string
          device_platform: string | null
          id: string
          notes: string | null
        }
        ComputedFields: never
        Insert: {
          ack_type?: string
          acknowledged_at?: string
          assignment_id: string
          crew_id: string
          device_platform?: string | null
          id?: string
          notes?: string | null
        }
        Update: {
          ack_type?: string
          acknowledged_at?: string
          assignment_id?: string
          crew_id?: string
          device_platform?: string | null
          id?: string
          notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "call_acknowledgments_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "call_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_acknowledgments_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_acknowledgments_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "call_acknowledgments_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "call_acknowledgments_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_acknowledgments_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_acknowledgments_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_acknowledgments_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
        ]
      }
      call_assignments: {
        Row: {
          call_id: string
          cascade_batch_id: string | null
          cascade_position: number | null
          employee_id: string
          eta_minutes: number | null
          id: string
          is_recall: boolean
          needs_reconfirmation: boolean
          notes: string | null
          offer_expires_at: string | null
          offer_type: string
          offered_at: string
          override_at: string | null
          override_by: string | null
          override_reason: string | null
          recall_requested_by: string | null
          reconfirmation_sent_at: string | null
          responded_at: string | null
          response_code: number | null
          skip_reason: string | null
          status: string
          twilio_message_sid: string | null
          wave_number: number
        }
        ComputedFields: never
        Insert: {
          call_id: string
          cascade_batch_id?: string | null
          cascade_position?: number | null
          employee_id: string
          eta_minutes?: number | null
          id?: string
          is_recall?: boolean
          needs_reconfirmation?: boolean
          notes?: string | null
          offer_expires_at?: string | null
          offer_type?: string
          offered_at?: string
          override_at?: string | null
          override_by?: string | null
          override_reason?: string | null
          recall_requested_by?: string | null
          reconfirmation_sent_at?: string | null
          responded_at?: string | null
          response_code?: number | null
          skip_reason?: string | null
          status?: string
          twilio_message_sid?: string | null
          wave_number?: number
        }
        Update: {
          call_id?: string
          cascade_batch_id?: string | null
          cascade_position?: number | null
          employee_id?: string
          eta_minutes?: number | null
          id?: string
          is_recall?: boolean
          needs_reconfirmation?: boolean
          notes?: string | null
          offer_expires_at?: string | null
          offer_type?: string
          offered_at?: string
          override_at?: string | null
          override_by?: string | null
          override_reason?: string | null
          recall_requested_by?: string | null
          reconfirmation_sent_at?: string | null
          responded_at?: string | null
          response_code?: number | null
          skip_reason?: string | null
          status?: string
          twilio_message_sid?: string | null
          wave_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "call_assignments_call_id_fkey"
            columns: ["call_id"]
            isOneToOne: false
            referencedRelation: "labor_calls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_assignments_call_id_fkey"
            columns: ["call_id"]
            isOneToOne: false
            referencedRelation: "v_crew_call_sheet"
            referencedColumns: ["call_id"]
          },
          {
            foreignKeyName: "call_assignments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_assignments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "call_assignments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "call_assignments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_assignments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_assignments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_assignments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_assignments_override_by_fkey"
            columns: ["override_by"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_assignments_override_by_fkey"
            columns: ["override_by"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "call_assignments_override_by_fkey"
            columns: ["override_by"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "call_assignments_override_by_fkey"
            columns: ["override_by"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_assignments_override_by_fkey"
            columns: ["override_by"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_assignments_override_by_fkey"
            columns: ["override_by"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_assignments_override_by_fkey"
            columns: ["override_by"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
        ]
      }
      call_blocks: {
        Row: {
          block_title: string
          created_at: string
          id: string
          notes: string | null
          require_all_calls: boolean
          show_id: string
        }
        ComputedFields: never
        Insert: {
          block_title: string
          created_at?: string
          id?: string
          notes?: string | null
          require_all_calls?: boolean
          show_id: string
        }
        Update: {
          block_title?: string
          created_at?: string
          id?: string
          notes?: string | null
          require_all_calls?: boolean
          show_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "call_blocks_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_blocks_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "call_blocks_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_dispatch_kpis"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "call_blocks_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_budget_burn_and_penalties"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "call_blocks_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_financial_summary"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "call_blocks_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_training_hours_report"
            referencedColumns: ["show_id"]
          },
        ]
      }
      call_carpool_riders: {
        Row: {
          carpool_id: string
          created_at: string
          rider_crew_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          carpool_id: string
          created_at?: string
          rider_crew_id: string
          status?: string
        }
        Update: {
          carpool_id?: string
          created_at?: string
          rider_crew_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "call_carpool_riders_carpool_id_fkey"
            columns: ["carpool_id"]
            isOneToOne: false
            referencedRelation: "call_carpools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_carpool_riders_rider_crew_id_fkey"
            columns: ["rider_crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_carpool_riders_rider_crew_id_fkey"
            columns: ["rider_crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "call_carpool_riders_rider_crew_id_fkey"
            columns: ["rider_crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "call_carpool_riders_rider_crew_id_fkey"
            columns: ["rider_crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_carpool_riders_rider_crew_id_fkey"
            columns: ["rider_crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_carpool_riders_rider_crew_id_fkey"
            columns: ["rider_crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_carpool_riders_rider_crew_id_fkey"
            columns: ["rider_crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
        ]
      }
      call_carpools: {
        Row: {
          call_id: string
          created_at: string
          departure_city: string
          departure_time: string | null
          driver_crew_id: string
          id: string
          notes: string | null
          seats_available: number
        }
        ComputedFields: never
        Insert: {
          call_id: string
          created_at?: string
          departure_city: string
          departure_time?: string | null
          driver_crew_id: string
          id?: string
          notes?: string | null
          seats_available?: number
        }
        Update: {
          call_id?: string
          created_at?: string
          departure_city?: string
          departure_time?: string | null
          driver_crew_id?: string
          id?: string
          notes?: string | null
          seats_available?: number
        }
        Relationships: [
          {
            foreignKeyName: "call_carpools_call_id_fkey"
            columns: ["call_id"]
            isOneToOne: false
            referencedRelation: "labor_calls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_carpools_call_id_fkey"
            columns: ["call_id"]
            isOneToOne: false
            referencedRelation: "v_crew_call_sheet"
            referencedColumns: ["call_id"]
          },
          {
            foreignKeyName: "call_carpools_driver_crew_id_fkey"
            columns: ["driver_crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_carpools_driver_crew_id_fkey"
            columns: ["driver_crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "call_carpools_driver_crew_id_fkey"
            columns: ["driver_crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "call_carpools_driver_crew_id_fkey"
            columns: ["driver_crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_carpools_driver_crew_id_fkey"
            columns: ["driver_crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_carpools_driver_crew_id_fkey"
            columns: ["driver_crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_carpools_driver_crew_id_fkey"
            columns: ["driver_crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
        ]
      }
      call_change_requests: {
        Row: {
          created_at: string
          from_assignment_id: string
          id: string
          reason: string | null
          request_type: string
          requesting_crew_id: string
          review_notes: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          target_call_id: string | null
          target_crew_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          from_assignment_id: string
          id?: string
          reason?: string | null
          request_type?: string
          requesting_crew_id: string
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          target_call_id?: string | null
          target_crew_id?: string | null
        }
        Update: {
          created_at?: string
          from_assignment_id?: string
          id?: string
          reason?: string | null
          request_type?: string
          requesting_crew_id?: string
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          target_call_id?: string | null
          target_crew_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "call_change_requests_from_assignment_id_fkey"
            columns: ["from_assignment_id"]
            isOneToOne: false
            referencedRelation: "call_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_change_requests_requesting_crew_id_fkey"
            columns: ["requesting_crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_change_requests_requesting_crew_id_fkey"
            columns: ["requesting_crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "call_change_requests_requesting_crew_id_fkey"
            columns: ["requesting_crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "call_change_requests_requesting_crew_id_fkey"
            columns: ["requesting_crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_change_requests_requesting_crew_id_fkey"
            columns: ["requesting_crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_change_requests_requesting_crew_id_fkey"
            columns: ["requesting_crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_change_requests_requesting_crew_id_fkey"
            columns: ["requesting_crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_change_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_change_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "call_change_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "call_change_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_change_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_change_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_change_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_change_requests_target_call_id_fkey"
            columns: ["target_call_id"]
            isOneToOne: false
            referencedRelation: "labor_calls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_change_requests_target_call_id_fkey"
            columns: ["target_call_id"]
            isOneToOne: false
            referencedRelation: "v_crew_call_sheet"
            referencedColumns: ["call_id"]
          },
          {
            foreignKeyName: "call_change_requests_target_crew_id_fkey"
            columns: ["target_crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_change_requests_target_crew_id_fkey"
            columns: ["target_crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "call_change_requests_target_crew_id_fkey"
            columns: ["target_crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "call_change_requests_target_crew_id_fkey"
            columns: ["target_crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_change_requests_target_crew_id_fkey"
            columns: ["target_crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_change_requests_target_crew_id_fkey"
            columns: ["target_crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_change_requests_target_crew_id_fkey"
            columns: ["target_crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
        ]
      }
      call_recall_and_grace_events: {
        Row: {
          approved_by_crew_id: string | null
          call_id: string | null
          created_at: string
          crew_id: string
          event_category: string
          gap_minutes: number | null
          id: string
          minimum_hours_triggered: number
          notes: string | null
          recalled_at: string | null
          released_at: string | null
          show_id: string
          timecard_id: string | null
        }
        ComputedFields: never
        Insert: {
          approved_by_crew_id?: string | null
          call_id?: string | null
          created_at?: string
          crew_id: string
          event_category?: string
          gap_minutes?: number | null
          id?: string
          minimum_hours_triggered?: number
          notes?: string | null
          recalled_at?: string | null
          released_at?: string | null
          show_id: string
          timecard_id?: string | null
        }
        Update: {
          approved_by_crew_id?: string | null
          call_id?: string | null
          created_at?: string
          crew_id?: string
          event_category?: string
          gap_minutes?: number | null
          id?: string
          minimum_hours_triggered?: number
          notes?: string | null
          recalled_at?: string | null
          released_at?: string | null
          show_id?: string
          timecard_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "call_recall_and_grace_events_approved_by_crew_id_fkey"
            columns: ["approved_by_crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_recall_and_grace_events_approved_by_crew_id_fkey"
            columns: ["approved_by_crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "call_recall_and_grace_events_approved_by_crew_id_fkey"
            columns: ["approved_by_crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "call_recall_and_grace_events_approved_by_crew_id_fkey"
            columns: ["approved_by_crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_recall_and_grace_events_approved_by_crew_id_fkey"
            columns: ["approved_by_crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_recall_and_grace_events_approved_by_crew_id_fkey"
            columns: ["approved_by_crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_recall_and_grace_events_approved_by_crew_id_fkey"
            columns: ["approved_by_crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_recall_and_grace_events_call_id_fkey"
            columns: ["call_id"]
            isOneToOne: false
            referencedRelation: "labor_calls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_recall_and_grace_events_call_id_fkey"
            columns: ["call_id"]
            isOneToOne: false
            referencedRelation: "v_crew_call_sheet"
            referencedColumns: ["call_id"]
          },
          {
            foreignKeyName: "call_recall_and_grace_events_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_recall_and_grace_events_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "call_recall_and_grace_events_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "call_recall_and_grace_events_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_recall_and_grace_events_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_recall_and_grace_events_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_recall_and_grace_events_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_recall_and_grace_events_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_recall_and_grace_events_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "call_recall_and_grace_events_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_dispatch_kpis"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "call_recall_and_grace_events_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_budget_burn_and_penalties"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "call_recall_and_grace_events_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_financial_summary"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "call_recall_and_grace_events_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_training_hours_report"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "call_recall_and_grace_events_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: false
            referencedRelation: "shift_timecards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_recall_and_grace_events_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["timecard_id"]
          },
          {
            foreignKeyName: "call_recall_and_grace_events_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: false
            referencedRelation: "v_active_shift_compliance"
            referencedColumns: ["timecard_id"]
          },
          {
            foreignKeyName: "call_recall_and_grace_events_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: false
            referencedRelation: "v_client_billing_calc"
            referencedColumns: ["timecard_id"]
          },
          {
            foreignKeyName: "call_recall_and_grace_events_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: false
            referencedRelation: "v_shift_payroll_calc"
            referencedColumns: ["timecard_id"]
          },
        ]
      }
      call_template_items: {
        Row: {
          call_instructions: string | null
          call_phase: string
          day_offset: number
          dress_code: string | null
          duration_hours: number
          headcount_needed: number
          id: string
          position_id: number | null
          required_skill_id: number | null
          required_tools: string | null
          start_time_local: string
          template_id: string
        }
        ComputedFields: never
        Insert: {
          call_instructions?: string | null
          call_phase: string
          day_offset?: number
          dress_code?: string | null
          duration_hours?: number
          headcount_needed?: number
          id?: string
          position_id?: number | null
          required_skill_id?: number | null
          required_tools?: string | null
          start_time_local: string
          template_id: string
        }
        Update: {
          call_instructions?: string | null
          call_phase?: string
          day_offset?: number
          dress_code?: string | null
          duration_hours?: number
          headcount_needed?: number
          id?: string
          position_id?: number | null
          required_skill_id?: number | null
          required_tools?: string | null
          start_time_local?: string
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "call_template_items_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_template_items_required_skill_id_fkey"
            columns: ["required_skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_template_items_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "call_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      call_templates: {
        Row: {
          contract_id: string | null
          created_at: string
          created_by: string | null
          id: string
          notes: string | null
          template_name: string
          venue_id: string | null
        }
        ComputedFields: never
        Insert: {
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          template_name: string
          venue_id?: string | null
        }
        Update: {
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          template_name?: string
          venue_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "call_templates_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_templates_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      client_call_request_items: {
        Row: {
          call_end: string
          call_phase: string
          call_start: string
          created_at: string
          headcount_requested: number
          id: string
          notes: string | null
          position_id: number | null
          request_id: string
        }
        ComputedFields: never
        Insert: {
          call_end: string
          call_phase?: string
          call_start: string
          created_at?: string
          headcount_requested?: number
          id?: string
          notes?: string | null
          position_id?: number | null
          request_id: string
        }
        Update: {
          call_end?: string
          call_phase?: string
          call_start?: string
          created_at?: string
          headcount_requested?: number
          id?: string
          notes?: string | null
          position_id?: number | null
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_call_request_items_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_call_request_items_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "client_call_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      client_call_requests: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          converted_show_id: string | null
          created_at: string
          customer_id: string
          event_end_date: string
          event_start_date: string
          id: string
          po_number: string | null
          request_status: string
          requested_show_name: string
          site_contact_name: string | null
          site_contact_phone: string | null
          special_notes: string | null
          submitted_at: string | null
          updated_at: string
          venue_id: string | null
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          converted_show_id?: string | null
          created_at?: string
          customer_id: string
          event_end_date: string
          event_start_date: string
          id?: string
          po_number?: string | null
          request_status?: string
          requested_show_name: string
          site_contact_name?: string | null
          site_contact_phone?: string | null
          special_notes?: string | null
          submitted_at?: string | null
          updated_at?: string
          venue_id?: string | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          converted_show_id?: string | null
          created_at?: string
          customer_id?: string
          event_end_date?: string
          event_start_date?: string
          id?: string
          po_number?: string | null
          request_status?: string
          requested_show_name?: string
          site_contact_name?: string | null
          site_contact_phone?: string | null
          special_notes?: string | null
          submitted_at?: string | null
          updated_at?: string
          venue_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_call_requests_converted_show_id_fkey"
            columns: ["converted_show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_call_requests_converted_show_id_fkey"
            columns: ["converted_show_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "client_call_requests_converted_show_id_fkey"
            columns: ["converted_show_id"]
            isOneToOne: false
            referencedRelation: "v_dispatch_kpis"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "client_call_requests_converted_show_id_fkey"
            columns: ["converted_show_id"]
            isOneToOne: false
            referencedRelation: "v_show_budget_burn_and_penalties"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "client_call_requests_converted_show_id_fkey"
            columns: ["converted_show_id"]
            isOneToOne: false
            referencedRelation: "v_show_financial_summary"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "client_call_requests_converted_show_id_fkey"
            columns: ["converted_show_id"]
            isOneToOne: false
            referencedRelation: "v_training_hours_report"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "client_call_requests_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_call_requests_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_client_credit_standing"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "client_call_requests_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      client_level_overrides: {
        Row: {
          customer_id: string
          level_number: number
          override_bill_rate: number | null
          override_pay_rate: number | null
        }
        ComputedFields: never
        Insert: {
          customer_id: string
          level_number: number
          override_bill_rate?: number | null
          override_pay_rate?: number | null
        }
        Update: {
          customer_id?: string
          level_number?: number
          override_bill_rate?: number | null
          override_pay_rate?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "client_level_overrides_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_level_overrides_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_client_credit_standing"
            referencedColumns: ["customer_id"]
          },
        ]
      }
      conduct_offense_types: {
        Row: {
          auto_restrict_scope: string | null
          category: string
          code: string
          default_points: number
          default_severity: number
          description: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          auto_restrict_scope?: string | null
          category: string
          code: string
          default_points?: number
          default_severity?: number
          description?: string | null
          title: string
        }
        Update: {
          auto_restrict_scope?: string | null
          category?: string
          code?: string
          default_points?: number
          default_severity?: number
          description?: string | null
          title?: string
        }
        Relationships: []
      }
      conduct_penalty_rules: {
        Row: {
          id: string
          is_active: boolean
          notes: string | null
          occurrence_threshold: number
          offense_code: string
          penalty_action: string
          rolling_days: number
          skip_calls_count: number
          suspension_days: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          is_active?: boolean
          notes?: string | null
          occurrence_threshold: number
          offense_code: string
          penalty_action: string
          rolling_days?: number
          skip_calls_count?: number
          suspension_days?: number
        }
        Update: {
          id?: string
          is_active?: boolean
          notes?: string | null
          occurrence_threshold?: number
          offense_code?: string
          penalty_action?: string
          rolling_days?: number
          skip_calls_count?: number
          suspension_days?: number
        }
        Relationships: [
          {
            foreignKeyName: "conduct_penalty_rules_offense_code_fkey"
            columns: ["offense_code"]
            isOneToOne: false
            referencedRelation: "conduct_offense_types"
            referencedColumns: ["code"]
          },
        ]
      }
      contacts: {
        Row: {
          created_at: string | null
          email: string | null
          first_name: string
          id: string
          last_name: string | null
          mobile_phone: string | null
          notes: string | null
          phone: string | null
          title_role: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          email?: string | null
          first_name: string
          id?: string
          last_name?: string | null
          mobile_phone?: string | null
          notes?: string | null
          phone?: string | null
          title_role?: string | null
        }
        Update: {
          created_at?: string | null
          email?: string | null
          first_name?: string
          id?: string
          last_name?: string | null
          mobile_phone?: string | null
          notes?: string | null
          phone?: string | null
          title_role?: string | null
        }
        Relationships: []
      }
      contract_dispatch_deadlines: {
        Row: {
          contract_id: string | null
          created_at: string
          id: string
          max_hours_before_call: number | null
          min_hours_before_call: number
          notes: string | null
          offer_mode: string
          response_ttl_minutes: number
        }
        ComputedFields: never
        Insert: {
          contract_id?: string | null
          created_at?: string
          id?: string
          max_hours_before_call?: number | null
          min_hours_before_call?: number
          notes?: string | null
          offer_mode?: string
          response_ttl_minutes?: number
        }
        Update: {
          contract_id?: string | null
          created_at?: string
          id?: string
          max_hours_before_call?: number | null
          min_hours_before_call?: number
          notes?: string | null
          offer_mode?: string
          response_ttl_minutes?: number
        }
        Relationships: [
          {
            foreignKeyName: "contract_dispatch_deadlines_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_level_rates: {
        Row: {
          base_pay_rate: number
          contract_id: string
          default_bill_rate: number | null
          level_name: string
          level_number: number
          ot_pay_rate: number | null
          show_call_rate: number | null
        }
        ComputedFields: never
        Insert: {
          base_pay_rate: number
          contract_id: string
          default_bill_rate?: number | null
          level_name?: string
          level_number: number
          ot_pay_rate?: number | null
          show_call_rate?: number | null
        }
        Update: {
          base_pay_rate?: number
          contract_id?: string
          default_bill_rate?: number | null
          level_name?: string
          level_number?: number
          ot_pay_rate?: number | null
          show_call_rate?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "contract_level_rates_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_rates: {
        Row: {
          amount: number
          bill_amount: number | null
          billing_unit: string
          contract_id: string
          created_at: string
          effective_end: string | null
          effective_start: string
          id: string
          is_active: boolean
          level_number: number | null
          max_amount: number | null
          min_amount: number | null
          notes: string | null
          rate_category: string
          rate_code: string
          rate_name: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          bill_amount?: number | null
          billing_unit?: string
          contract_id: string
          created_at?: string
          effective_end?: string | null
          effective_start: string
          id?: string
          is_active?: boolean
          level_number?: number | null
          max_amount?: number | null
          min_amount?: number | null
          notes?: string | null
          rate_category?: string
          rate_code: string
          rate_name: string
        }
        Update: {
          amount?: number
          bill_amount?: number | null
          billing_unit?: string
          contract_id?: string
          created_at?: string
          effective_end?: string | null
          effective_start?: string
          id?: string
          is_active?: boolean
          level_number?: number | null
          max_amount?: number | null
          min_amount?: number | null
          notes?: string | null
          rate_category?: string
          rate_code?: string
          rate_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_rates_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      contracts: {
        Row: {
          all_hands_level: number | null
          all_hands_position_id: number | null
          allow_all_hands_toggle: boolean
          collapse_l2_to_all_hands: boolean
          contract_end_date: string | null
          contract_name: string
          contract_start_date: string
          cover_sheet_certification_text: string | null
          cover_sheet_payment_instruction: string | null
          created_at: string
          custom_benefits: NonNullable<Json>
          default_billing_mode: string
          dues_rate: number
          employer_id: string | null
          flex_plan_rate: number
          id: string
          import_rules: string | null
          is_active: boolean
          last_cola_pct: number | null
          legacy_rates_id: number | null
          meal_penalty_trigger_hours: number
          min_call_hours: number
          notes: string | null
          parent_contract_id: string | null
          parsing_rules: NonNullable<Json>
          pdf_file_name: string | null
          pdf_storage_path: string | null
          print_template_style: string
          record_prem_hours_default: number
          require_good_standing_for_dispatch: boolean
          ret_plan_rate: number
          rules_json: NonNullable<Json>
          short_notice_cancel_cutoff_hours: number
          short_notice_cancel_min_hours: number
          show_call_rate_default: number
          special_rate_default: number
          split_by_room_silo: boolean
          ta_rate_spec_default: number
          ta_rate1_default: number
          training_fund_rate: number
          turnaround_window_hours: number
          vac_plan_rate: number
          version_number: number
        }
        ComputedFields: never
        Insert: {
          all_hands_level?: number | null
          all_hands_position_id?: number | null
          allow_all_hands_toggle?: boolean
          collapse_l2_to_all_hands?: boolean
          contract_end_date?: string | null
          contract_name: string
          contract_start_date: string
          cover_sheet_certification_text?: string | null
          cover_sheet_payment_instruction?: string | null
          created_at?: string
          custom_benefits?: NonNullable<Json>
          default_billing_mode?: string
          dues_rate?: number
          employer_id?: string | null
          flex_plan_rate?: number
          id?: string
          import_rules?: string | null
          is_active?: boolean
          last_cola_pct?: number | null
          legacy_rates_id?: number | null
          meal_penalty_trigger_hours?: number
          min_call_hours?: number
          notes?: string | null
          parent_contract_id?: string | null
          parsing_rules?: NonNullable<Json>
          pdf_file_name?: string | null
          pdf_storage_path?: string | null
          print_template_style?: string
          record_prem_hours_default?: number
          require_good_standing_for_dispatch?: boolean
          ret_plan_rate?: number
          rules_json?: NonNullable<Json>
          short_notice_cancel_cutoff_hours?: number
          short_notice_cancel_min_hours?: number
          show_call_rate_default?: number
          special_rate_default?: number
          split_by_room_silo?: boolean
          ta_rate_spec_default?: number
          ta_rate1_default?: number
          training_fund_rate?: number
          turnaround_window_hours?: number
          vac_plan_rate?: number
          version_number?: number
        }
        Update: {
          all_hands_level?: number | null
          all_hands_position_id?: number | null
          allow_all_hands_toggle?: boolean
          collapse_l2_to_all_hands?: boolean
          contract_end_date?: string | null
          contract_name?: string
          contract_start_date?: string
          created_at?: string
          custom_benefits?: NonNullable<Json>
          default_billing_mode?: string
          dues_rate?: number
          employer_id?: string | null
          flex_plan_rate?: number
          id?: string
          import_rules?: string | null
          is_active?: boolean
          last_cola_pct?: number | null
          legacy_rates_id?: number | null
          meal_penalty_trigger_hours?: number
          min_call_hours?: number
          notes?: string | null
          parent_contract_id?: string | null
          parsing_rules?: NonNullable<Json>
          pdf_file_name?: string | null
          pdf_storage_path?: string | null
          print_template_style?: string
          record_prem_hours_default?: number
          require_good_standing_for_dispatch?: boolean
          ret_plan_rate?: number
          rules_json?: NonNullable<Json>
          short_notice_cancel_cutoff_hours?: number
          short_notice_cancel_min_hours?: number
          show_call_rate_default?: number
          special_rate_default?: number
          split_by_room_silo?: boolean
          ta_rate_spec_default?: number
          ta_rate1_default?: number
          training_fund_rate?: number
          turnaround_window_hours?: number
          vac_plan_rate?: number
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "contracts_all_hands_position_id_fkey"
            columns: ["all_hands_position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_employer_id_fkey"
            columns: ["employer_id"]
            isOneToOne: false
            referencedRelation: "employers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_parent_contract_id_fkey"
            columns: ["parent_contract_id"]
            isOneToOne: false
            referencedRelation: "master_contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      crew_conduct_incidents: {
        Row: {
          action_taken: string
          assignment_id: string | null
          attachment_urls: NonNullable<Json>
          call_id: string | null
          created_at: string
          crew_id: string
          customer_id: string | null
          description: string
          expires_on: string | null
          hours_notice_before_call: number | null
          id: string
          incident_date: string
          minutes_late: number | null
          notice_given_at: string | null
          offense_code: string
          points_assessed: number
          reported_by_steward_id: string | null
          resolution_status: string
          show_id: string | null
          timecard_id: string | null
          updated_at: string
          venue_id: string | null
          witness_names: string | null
        }
        ComputedFields: never
        Insert: {
          action_taken?: string
          assignment_id?: string | null
          attachment_urls?: NonNullable<Json>
          call_id?: string | null
          created_at?: string
          crew_id: string
          customer_id?: string | null
          description: string
          expires_on?: string | null
          hours_notice_before_call?: number | null
          id?: string
          incident_date?: string
          minutes_late?: number | null
          notice_given_at?: string | null
          offense_code: string
          points_assessed?: number
          reported_by_steward_id?: string | null
          resolution_status?: string
          show_id?: string | null
          timecard_id?: string | null
          updated_at?: string
          venue_id?: string | null
          witness_names?: string | null
        }
        Update: {
          action_taken?: string
          assignment_id?: string | null
          attachment_urls?: NonNullable<Json>
          call_id?: string | null
          created_at?: string
          crew_id?: string
          customer_id?: string | null
          description?: string
          expires_on?: string | null
          hours_notice_before_call?: number | null
          id?: string
          incident_date?: string
          minutes_late?: number | null
          notice_given_at?: string | null
          offense_code?: string
          points_assessed?: number
          reported_by_steward_id?: string | null
          resolution_status?: string
          show_id?: string | null
          timecard_id?: string | null
          updated_at?: string
          venue_id?: string | null
          witness_names?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crew_conduct_incidents_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "call_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_conduct_incidents_call_id_fkey"
            columns: ["call_id"]
            isOneToOne: false
            referencedRelation: "labor_calls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_conduct_incidents_call_id_fkey"
            columns: ["call_id"]
            isOneToOne: false
            referencedRelation: "v_crew_call_sheet"
            referencedColumns: ["call_id"]
          },
          {
            foreignKeyName: "crew_conduct_incidents_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_conduct_incidents_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "crew_conduct_incidents_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "crew_conduct_incidents_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_conduct_incidents_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_conduct_incidents_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_conduct_incidents_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_conduct_incidents_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_conduct_incidents_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_client_credit_standing"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "crew_conduct_incidents_offense_code_fkey"
            columns: ["offense_code"]
            isOneToOne: false
            referencedRelation: "conduct_offense_types"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "crew_conduct_incidents_reported_by_steward_id_fkey"
            columns: ["reported_by_steward_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_conduct_incidents_reported_by_steward_id_fkey"
            columns: ["reported_by_steward_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "crew_conduct_incidents_reported_by_steward_id_fkey"
            columns: ["reported_by_steward_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "crew_conduct_incidents_reported_by_steward_id_fkey"
            columns: ["reported_by_steward_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_conduct_incidents_reported_by_steward_id_fkey"
            columns: ["reported_by_steward_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_conduct_incidents_reported_by_steward_id_fkey"
            columns: ["reported_by_steward_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_conduct_incidents_reported_by_steward_id_fkey"
            columns: ["reported_by_steward_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_conduct_incidents_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_conduct_incidents_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "crew_conduct_incidents_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_dispatch_kpis"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "crew_conduct_incidents_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_budget_burn_and_penalties"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "crew_conduct_incidents_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_financial_summary"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "crew_conduct_incidents_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_training_hours_report"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "crew_conduct_incidents_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_conduct_timecard"
            columns: ["timecard_id"]
            isOneToOne: false
            referencedRelation: "shift_timecards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_conduct_timecard"
            columns: ["timecard_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["timecard_id"]
          },
          {
            foreignKeyName: "fk_conduct_timecard"
            columns: ["timecard_id"]
            isOneToOne: false
            referencedRelation: "v_active_shift_compliance"
            referencedColumns: ["timecard_id"]
          },
          {
            foreignKeyName: "fk_conduct_timecard"
            columns: ["timecard_id"]
            isOneToOne: false
            referencedRelation: "v_client_billing_calc"
            referencedColumns: ["timecard_id"]
          },
          {
            foreignKeyName: "fk_conduct_timecard"
            columns: ["timecard_id"]
            isOneToOne: false
            referencedRelation: "v_shift_payroll_calc"
            referencedColumns: ["timecard_id"]
          },
        ]
      }
      crew_eligibility_restrictions: {
        Row: {
          approved_by_id: string | null
          calls_skipped_so_far: number
          calls_to_skip_total: number
          created_at: string
          crew_id: string
          customer_id: string | null
          effective_end: string | null
          effective_start: string
          id: string
          is_active: boolean
          lifted_at: string | null
          lifted_by: string | null
          position_id: number | null
          reason: string
          reinstatement_notes: string | null
          scope: string
          source_incident_id: string | null
          venue_id: string | null
        }
        ComputedFields: never
        Insert: {
          approved_by_id?: string | null
          calls_skipped_so_far?: number
          calls_to_skip_total?: number
          created_at?: string
          crew_id: string
          customer_id?: string | null
          effective_end?: string | null
          effective_start?: string
          id?: string
          is_active?: boolean
          lifted_at?: string | null
          lifted_by?: string | null
          position_id?: number | null
          reason: string
          reinstatement_notes?: string | null
          scope: string
          source_incident_id?: string | null
          venue_id?: string | null
        }
        Update: {
          approved_by_id?: string | null
          calls_skipped_so_far?: number
          calls_to_skip_total?: number
          created_at?: string
          crew_id?: string
          customer_id?: string | null
          effective_end?: string | null
          effective_start?: string
          id?: string
          is_active?: boolean
          lifted_at?: string | null
          lifted_by?: string | null
          position_id?: number | null
          reason?: string
          reinstatement_notes?: string | null
          scope?: string
          source_incident_id?: string | null
          venue_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crew_eligibility_restrictions_approved_by_id_fkey"
            columns: ["approved_by_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_eligibility_restrictions_approved_by_id_fkey"
            columns: ["approved_by_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "crew_eligibility_restrictions_approved_by_id_fkey"
            columns: ["approved_by_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "crew_eligibility_restrictions_approved_by_id_fkey"
            columns: ["approved_by_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_eligibility_restrictions_approved_by_id_fkey"
            columns: ["approved_by_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_eligibility_restrictions_approved_by_id_fkey"
            columns: ["approved_by_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_eligibility_restrictions_approved_by_id_fkey"
            columns: ["approved_by_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_eligibility_restrictions_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_eligibility_restrictions_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "crew_eligibility_restrictions_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "crew_eligibility_restrictions_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_eligibility_restrictions_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_eligibility_restrictions_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_eligibility_restrictions_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_eligibility_restrictions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_eligibility_restrictions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_client_credit_standing"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "crew_eligibility_restrictions_lifted_by_fkey"
            columns: ["lifted_by"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_eligibility_restrictions_lifted_by_fkey"
            columns: ["lifted_by"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "crew_eligibility_restrictions_lifted_by_fkey"
            columns: ["lifted_by"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "crew_eligibility_restrictions_lifted_by_fkey"
            columns: ["lifted_by"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_eligibility_restrictions_lifted_by_fkey"
            columns: ["lifted_by"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_eligibility_restrictions_lifted_by_fkey"
            columns: ["lifted_by"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_eligibility_restrictions_lifted_by_fkey"
            columns: ["lifted_by"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_eligibility_restrictions_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_eligibility_restrictions_source_incident_id_fkey"
            columns: ["source_incident_id"]
            isOneToOne: false
            referencedRelation: "crew_conduct_incidents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_eligibility_restrictions_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      crew_emergency_contacts: {
        Row: {
          alt_phone: string | null
          contact_name: string
          created_at: string
          crew_id: string
          id: string
          is_primary: boolean
          phone: string
          relationship: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alt_phone?: string | null
          contact_name: string
          created_at?: string
          crew_id: string
          id?: string
          is_primary?: boolean
          phone: string
          relationship?: string | null
          updated_at?: string
        }
        Update: {
          alt_phone?: string | null
          contact_name?: string
          created_at?: string
          crew_id?: string
          id?: string
          is_primary?: boolean
          phone?: string
          relationship?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crew_emergency_contacts_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_emergency_contacts_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "crew_emergency_contacts_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "crew_emergency_contacts_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_emergency_contacts_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_emergency_contacts_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_emergency_contacts_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
        ]
      }
      crew_infractions: {
        Row: {
          category: string
          created_at: string | null
          employee_id: string
          id: string
          infraction_date: string | null
          notes: string | null
          resolved: boolean | null
          severity: string
          show_id: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string | null
          employee_id: string
          id?: string
          infraction_date?: string | null
          notes?: string | null
          resolved?: boolean | null
          severity?: string
          show_id?: string | null
        }
        Update: {
          category?: string
          created_at?: string | null
          employee_id?: string
          id?: string
          infraction_date?: string | null
          notes?: string | null
          resolved?: boolean | null
          severity?: string
          show_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crew_infractions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_infractions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "crew_infractions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "crew_infractions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_infractions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_infractions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_infractions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_infractions_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_infractions_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "crew_infractions_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_dispatch_kpis"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "crew_infractions_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_budget_burn_and_penalties"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "crew_infractions_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_financial_summary"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "crew_infractions_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_training_hours_report"
            referencedColumns: ["show_id"]
          },
        ]
      }
      crew_label_lists: {
        Row: {
          active: boolean
          badge_color: string | null
          created_at: string
          id: string
          is_default: boolean
          local_id: string | null
          name: string
          priority_order: number | null
          sort_mode: string | null
          sort_order: number
          sort_priority: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          badge_color?: string | null
          created_at?: string
          id?: string
          is_default?: boolean
          local_id?: string | null
          name: string
          priority_order?: number | null
          sort_mode?: string | null
          sort_order?: number
          sort_priority?: number
        }
        Update: {
          active?: boolean
          badge_color?: string | null
          created_at?: string
          id?: string
          is_default?: boolean
          local_id?: string | null
          name?: string
          priority_order?: number | null
          sort_mode?: string | null
          sort_order?: number
          sort_priority?: number
        }
        Relationships: []
      }
      crew_label_members: {
        Row: {
          created_at: string
          employee_id: string
          id: string
          list_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employee_id: string
          id?: string
          list_id: string
        }
        Update: {
          created_at?: string
          employee_id?: string
          id?: string
          list_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crew_label_members_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_label_members_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "crew_label_members_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "crew_label_members_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_label_members_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_label_members_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_label_members_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_label_members_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "crew_label_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      crew_members: {
        Row: {
          active: boolean
          address: string | null
          auth_user_id: string | null
          available_911: boolean | null
          available_911_updated_at: string | null
          avatar_url: string | null
          calendar_feed_token: string
          can_view_full_ssn: boolean
          cdl_class: string | null
          certifications: string | null
          city: string | null
          created_at: string
          cs_notes: string | null
          default_classification: Database["public"]["Enums"]["worker_classification"]
          doh: string | null
          dues_paid_through: string | null
          dues_standing: string
          email: string | null
          emergency_contact_name: string | null
          emergency_contact_phone: string | null
          first_name: string
          forklift_expiry: string | null
          full_name: string | null
          home_local_code: string | null
          id: string
          is_committee_member: boolean
          is_overhire: boolean
          kronos_id: string | null
          last_name: string
          last4_ssn: string | null
          legacy_access_id: number | null
          notify_enabled: boolean | null
          osha_expiry: string | null
          phone: string | null
          postal_code: string | null
          preferred_calendar_color_mode: string
          preferred_theme_mode: string
          role: string | null
          roster_classification: string
          sen_number: number | null
          state: string | null
          state_province: string | null
          stripe_connect_account_id: string | null
          tsj_id: number | null
          updated_at: string
          w9_verified: boolean
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          address?: string | null
          auth_user_id?: string | null
          available_911?: boolean | null
          available_911_updated_at?: string | null
          avatar_url?: string | null
          calendar_feed_token?: string
          can_view_full_ssn?: boolean
          cdl_class?: string | null
          certifications?: string | null
          city?: string | null
          created_at?: string
          cs_notes?: string | null
          default_classification?: Database["public"]["Enums"]["worker_classification"]
          doh?: string | null
          dues_paid_through?: string | null
          dues_standing?: string
          email?: string | null
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          first_name: string
          forklift_expiry?: string | null
          full_name?: never
          home_local_code?: string | null
          id?: string
          is_committee_member?: boolean
          is_overhire?: boolean
          kronos_id?: string | null
          last_name: string
          last4_ssn?: string | null
          legacy_access_id?: number | null
          notify_enabled?: boolean | null
          osha_expiry?: string | null
          phone?: string | null
          postal_code?: string | null
          preferred_calendar_color_mode?: string
          preferred_theme_mode?: string
          role?: string | null
          roster_classification?: string
          sen_number?: number | null
          state?: string | null
          state_province?: string | null
          stripe_connect_account_id?: string | null
          tsj_id?: number | null
          updated_at?: string
          w9_verified?: boolean
        }
        Update: {
          active?: boolean
          address?: string | null
          auth_user_id?: string | null
          available_911?: boolean | null
          available_911_updated_at?: string | null
          avatar_url?: string | null
          calendar_feed_token?: string
          can_view_full_ssn?: boolean
          cdl_class?: string | null
          certifications?: string | null
          city?: string | null
          created_at?: string
          cs_notes?: string | null
          default_classification?: Database["public"]["Enums"]["worker_classification"]
          doh?: string | null
          dues_paid_through?: string | null
          dues_standing?: string
          email?: string | null
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          first_name?: string
          forklift_expiry?: string | null
          full_name?: never
          home_local_code?: string | null
          id?: string
          is_committee_member?: boolean
          is_overhire?: boolean
          kronos_id?: string | null
          last_name?: string
          last4_ssn?: string | null
          legacy_access_id?: number | null
          notify_enabled?: boolean | null
          osha_expiry?: string | null
          phone?: string | null
          postal_code?: string | null
          preferred_calendar_color_mode?: string
          preferred_theme_mode?: string
          role?: string | null
          roster_classification?: string
          sen_number?: number | null
          state?: string | null
          state_province?: string | null
          stripe_connect_account_id?: string | null
          tsj_id?: number | null
          updated_at?: string
          w9_verified?: boolean
        }
        Relationships: []
      }
      crew_notification_prefs: {
        Row: {
          email_enabled: boolean
          employee_id: string
          pause_offers_until: string | null
          push_enabled: boolean
          quiet_hours_end: string | null
          quiet_hours_start: string | null
          sms_enabled: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          email_enabled?: boolean
          employee_id: string
          pause_offers_until?: string | null
          push_enabled?: boolean
          quiet_hours_end?: string | null
          quiet_hours_start?: string | null
          sms_enabled?: boolean
          updated_at?: string
        }
        Update: {
          email_enabled?: boolean
          employee_id?: string
          pause_offers_until?: string | null
          push_enabled?: boolean
          quiet_hours_end?: string | null
          quiet_hours_start?: string | null
          sms_enabled?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crew_notification_prefs_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: true
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_notification_prefs_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: true
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "crew_notification_prefs_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: true
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "crew_notification_prefs_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: true
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_notification_prefs_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: true
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_notification_prefs_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: true
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "crew_notification_prefs_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: true
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
        ]
      }
      customers: {
        Row: {
          address: string | null
          auth_user_id: string | null
          business_phone: string | null
          city: string | null
          company: string
          contact_first_name: string | null
          contact_last_name: string | null
          created_at: string
          credit_limit: number | null
          credit_status: string
          default_bill_markup_pct: number
          default_employer_id: string | null
          email: string | null
          factoring_eligible: boolean
          fax_number: string | null
          home_phone: string | null
          id: string
          job_title: string | null
          legacy_access_id: number | null
          mobile_phone: string | null
          payment_terms_days: number
          postal_code: string | null
          state_province: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          auth_user_id?: string | null
          business_phone?: string | null
          city?: string | null
          company: string
          contact_first_name?: string | null
          contact_last_name?: string | null
          created_at?: string
          credit_limit?: number | null
          credit_status?: string
          default_bill_markup_pct?: number
          default_employer_id?: string | null
          email?: string | null
          factoring_eligible?: boolean
          fax_number?: string | null
          home_phone?: string | null
          id?: string
          job_title?: string | null
          legacy_access_id?: number | null
          mobile_phone?: string | null
          payment_terms_days?: number
          postal_code?: string | null
          state_province?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          auth_user_id?: string | null
          business_phone?: string | null
          city?: string | null
          company?: string
          contact_first_name?: string | null
          contact_last_name?: string | null
          created_at?: string
          credit_limit?: number | null
          credit_status?: string
          default_bill_markup_pct?: number
          default_employer_id?: string | null
          email?: string | null
          factoring_eligible?: boolean
          fax_number?: string | null
          home_phone?: string | null
          id?: string
          job_title?: string | null
          legacy_access_id?: number | null
          mobile_phone?: string | null
          payment_terms_days?: number
          postal_code?: string | null
          state_province?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customers_default_employer_id_fkey"
            columns: ["default_employer_id"]
            isOneToOne: false
            referencedRelation: "employers"
            referencedColumns: ["id"]
          },
        ]
      }
      digital_tear_offs: {
        Row: {
          crew_id: string
          id: string
          issued_at: string
          snapshot_payload: NonNullable<Json>
          timecard_id: string
        }
        ComputedFields: never
        Insert: {
          crew_id: string
          id?: string
          issued_at?: string
          snapshot_payload: NonNullable<Json>
          timecard_id: string
        }
        Update: {
          crew_id?: string
          id?: string
          issued_at?: string
          snapshot_payload?: NonNullable<Json>
          timecard_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "digital_tear_offs_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "digital_tear_offs_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "digital_tear_offs_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "digital_tear_offs_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "digital_tear_offs_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "digital_tear_offs_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "digital_tear_offs_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "digital_tear_offs_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: true
            referencedRelation: "shift_timecards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "digital_tear_offs_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: true
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["timecard_id"]
          },
          {
            foreignKeyName: "digital_tear_offs_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: true
            referencedRelation: "v_active_shift_compliance"
            referencedColumns: ["timecard_id"]
          },
          {
            foreignKeyName: "digital_tear_offs_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: true
            referencedRelation: "v_client_billing_calc"
            referencedColumns: ["timecard_id"]
          },
          {
            foreignKeyName: "digital_tear_offs_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: true
            referencedRelation: "v_shift_payroll_calc"
            referencedColumns: ["timecard_id"]
          },
        ]
      }
      dispatch_notifications: {
        Row: {
          assigned_dispatcher_id: string | null
          call_id: string | null
          channel: string
          created_at: string
          delivery_status: string
          employee_id: string | null
          id: string
          is_unread_for_dispatch: boolean
          message_body: string
          notification_type: string
          provider_message_id: string | null
          recipient_address: string | null
          sent_by: string | null
          show_id: string | null
        }
        ComputedFields: never
        Insert: {
          assigned_dispatcher_id?: string | null
          call_id?: string | null
          channel?: string
          created_at?: string
          delivery_status?: string
          employee_id?: string | null
          id?: string
          is_unread_for_dispatch?: boolean
          message_body: string
          notification_type?: string
          provider_message_id?: string | null
          recipient_address?: string | null
          sent_by?: string | null
          show_id?: string | null
        }
        Update: {
          assigned_dispatcher_id?: string | null
          call_id?: string | null
          channel?: string
          created_at?: string
          delivery_status?: string
          employee_id?: string | null
          id?: string
          is_unread_for_dispatch?: boolean
          message_body?: string
          notification_type?: string
          provider_message_id?: string | null
          recipient_address?: string | null
          sent_by?: string | null
          show_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "dispatch_notifications_assigned_dispatcher_id_fkey"
            columns: ["assigned_dispatcher_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispatch_notifications_assigned_dispatcher_id_fkey"
            columns: ["assigned_dispatcher_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "dispatch_notifications_assigned_dispatcher_id_fkey"
            columns: ["assigned_dispatcher_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "dispatch_notifications_assigned_dispatcher_id_fkey"
            columns: ["assigned_dispatcher_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "dispatch_notifications_assigned_dispatcher_id_fkey"
            columns: ["assigned_dispatcher_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "dispatch_notifications_assigned_dispatcher_id_fkey"
            columns: ["assigned_dispatcher_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "dispatch_notifications_assigned_dispatcher_id_fkey"
            columns: ["assigned_dispatcher_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "dispatch_notifications_call_id_fkey"
            columns: ["call_id"]
            isOneToOne: false
            referencedRelation: "labor_calls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispatch_notifications_call_id_fkey"
            columns: ["call_id"]
            isOneToOne: false
            referencedRelation: "v_crew_call_sheet"
            referencedColumns: ["call_id"]
          },
          {
            foreignKeyName: "dispatch_notifications_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispatch_notifications_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "dispatch_notifications_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "dispatch_notifications_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "dispatch_notifications_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "dispatch_notifications_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "dispatch_notifications_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "dispatch_notifications_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispatch_notifications_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "dispatch_notifications_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_dispatch_kpis"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "dispatch_notifications_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_budget_burn_and_penalties"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "dispatch_notifications_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_financial_summary"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "dispatch_notifications_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_training_hours_report"
            referencedColumns: ["show_id"]
          },
        ]
      }
      employee_blackouts: {
        Row: {
          employee_id: string
          end_at: string
          id: number
          reason: string | null
          start_at: string
        }
        ComputedFields: never
        Insert: {
          employee_id: string
          end_at: string
          id?: number
          reason?: string | null
          start_at: string
        }
        Update: {
          employee_id?: string
          end_at?: string
          id?: number
          reason?: string | null
          start_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_blackouts_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_blackouts_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_blackouts_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_blackouts_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "employee_blackouts_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "employee_blackouts_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "employee_blackouts_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
        ]
      }
      employee_recurring_availability: {
        Row: {
          created_at: string
          day_of_week: number
          effective_from: string | null
          effective_until: string | null
          employee_id: string
          end_time: string
          id: number
          is_available: boolean
          reason: string | null
          start_time: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day_of_week: number
          effective_from?: string | null
          effective_until?: string | null
          employee_id: string
          end_time: string
          id?: number
          is_available?: boolean
          reason?: string | null
          start_time: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          day_of_week?: number
          effective_from?: string | null
          effective_until?: string | null
          employee_id?: string
          end_time?: string
          id?: number
          is_available?: boolean
          reason?: string | null
          start_time?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_recurring_availability_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_recurring_availability_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_recurring_availability_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_recurring_availability_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "employee_recurring_availability_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "employee_recurring_availability_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "employee_recurring_availability_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
        ]
      }
      employee_skills: {
        Row: {
          cert_expires_on: string | null
          employee_id: string
          priority_tier: number
          skill_id: number
        }
        ComputedFields: never
        Insert: {
          cert_expires_on?: string | null
          employee_id: string
          priority_tier?: number
          skill_id: number
        }
        Update: {
          cert_expires_on?: string | null
          employee_id?: string
          priority_tier?: number
          skill_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "employee_skills_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_skills_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_skills_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_skills_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "employee_skills_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "employee_skills_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "employee_skills_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "employee_skills_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_unavailability: {
        Row: {
          created_at: string
          employee_id: string
          id: string
          reason: string
          source_assignment_id: string | null
          unavailable_date: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employee_id: string
          id?: string
          reason?: string
          source_assignment_id?: string | null
          unavailable_date: string
        }
        Update: {
          created_at?: string
          employee_id?: string
          id?: string
          reason?: string
          source_assignment_id?: string | null
          unavailable_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_unavailability_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_unavailability_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_unavailability_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_unavailability_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "employee_unavailability_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "employee_unavailability_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "employee_unavailability_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "employee_unavailability_source_assignment_id_fkey"
            columns: ["source_assignment_id"]
            isOneToOne: false
            referencedRelation: "call_assignments"
            referencedColumns: ["id"]
          },
        ]
      }
      employer_contacts: {
        Row: {
          contact_id: string
          employer_id: string
          is_primary: boolean | null
          role_label: string | null
        }
        ComputedFields: never
        Insert: {
          contact_id: string
          employer_id: string
          is_primary?: boolean | null
          role_label?: string | null
        }
        Update: {
          contact_id?: string
          employer_id?: string
          is_primary?: boolean | null
          role_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employer_contacts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employer_contacts_employer_id_fkey"
            columns: ["employer_id"]
            isOneToOne: false
            referencedRelation: "employers"
            referencedColumns: ["id"]
          },
        ]
      }
      employer_venues: {
        Row: {
          created_at: string | null
          employer_id: string
          is_primary: boolean | null
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          employer_id: string
          is_primary?: boolean | null
          venue_id: string
        }
        Update: {
          created_at?: string | null
          employer_id?: string
          is_primary?: boolean | null
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employer_venues_employer_id_fkey"
            columns: ["employer_id"]
            isOneToOne: false
            referencedRelation: "employers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employer_venues_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      employers: {
        Row: {
          abi_company_code: string | null
          address: string | null
          business_phone: string | null
          calendar_color: string | null
          city: string | null
          contact_first_name: string | null
          contact_last_name: string | null
          country: string | null
          created_at: string
          email: string | null
          fax_number: string | null
          fein: string | null
          format_memory_json: NonNullable<Json>
          home_phone: string | null
          id: string
          job_title: string | null
          legacy_access_id: number | null
          legal_name: string
          mobile_phone: string | null
          notes: string | null
          payroll_export_format: string
          payroll_onboarding_notes: string | null
          payroll_portal_name: string | null
          payroll_portal_url: string | null
          postal_code: string | null
          state: string | null
          state_province: string | null
          updated_at: string
          website: string | null
          zip_code: string | null
        }
        ComputedFields: never
        Insert: {
          abi_company_code?: string | null
          address?: string | null
          business_phone?: string | null
          calendar_color?: string | null
          city?: string | null
          contact_first_name?: string | null
          contact_last_name?: string | null
          country?: string | null
          created_at?: string
          email?: string | null
          fax_number?: string | null
          fein?: string | null
          format_memory_json?: NonNullable<Json>
          home_phone?: string | null
          id?: string
          job_title?: string | null
          legacy_access_id?: number | null
          legal_name: string
          mobile_phone?: string | null
          notes?: string | null
          payroll_export_format?: string
          payroll_onboarding_notes?: string | null
          payroll_portal_name?: string | null
          payroll_portal_url?: string | null
          postal_code?: string | null
          state?: string | null
          state_province?: string | null
          updated_at?: string
          website?: string | null
          zip_code?: string | null
        }
        Update: {
          abi_company_code?: string | null
          address?: string | null
          business_phone?: string | null
          calendar_color?: string | null
          city?: string | null
          contact_first_name?: string | null
          contact_last_name?: string | null
          country?: string | null
          created_at?: string
          email?: string | null
          fax_number?: string | null
          fein?: string | null
          format_memory_json?: NonNullable<Json>
          home_phone?: string | null
          id?: string
          job_title?: string | null
          legacy_access_id?: number | null
          legal_name?: string
          mobile_phone?: string | null
          notes?: string | null
          payroll_export_format?: string
          payroll_onboarding_notes?: string | null
          payroll_portal_name?: string | null
          payroll_portal_url?: string | null
          postal_code?: string | null
          state?: string | null
          state_province?: string | null
          updated_at?: string
          website?: string | null
          zip_code?: string | null
        }
        Relationships: []
      }
      field_checkin_events: {
        Row: {
          call_id: string | null
          client_event_id: string
          crew_id: string
          device_id: string | null
          event_type: string
          id: string
          latitude: number | null
          longitude: number | null
          notes: string | null
          recorded_at: string
          show_id: string
          steward_id: string | null
          synced_at: string
          timecard_id: string | null
        }
        ComputedFields: never
        Insert: {
          call_id?: string | null
          client_event_id: string
          crew_id: string
          device_id?: string | null
          event_type: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          notes?: string | null
          recorded_at: string
          show_id: string
          steward_id?: string | null
          synced_at?: string
          timecard_id?: string | null
        }
        Update: {
          call_id?: string | null
          client_event_id?: string
          crew_id?: string
          device_id?: string | null
          event_type?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          notes?: string | null
          recorded_at?: string
          show_id?: string
          steward_id?: string | null
          synced_at?: string
          timecard_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "field_checkin_events_call_id_fkey"
            columns: ["call_id"]
            isOneToOne: false
            referencedRelation: "labor_calls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "field_checkin_events_call_id_fkey"
            columns: ["call_id"]
            isOneToOne: false
            referencedRelation: "v_crew_call_sheet"
            referencedColumns: ["call_id"]
          },
          {
            foreignKeyName: "field_checkin_events_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "field_checkin_events_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "field_checkin_events_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "field_checkin_events_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "field_checkin_events_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "field_checkin_events_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "field_checkin_events_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "field_checkin_events_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "field_checkin_events_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "field_checkin_events_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_dispatch_kpis"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "field_checkin_events_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_budget_burn_and_penalties"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "field_checkin_events_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_financial_summary"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "field_checkin_events_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_training_hours_report"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "field_checkin_events_steward_id_fkey"
            columns: ["steward_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "field_checkin_events_steward_id_fkey"
            columns: ["steward_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "field_checkin_events_steward_id_fkey"
            columns: ["steward_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "field_checkin_events_steward_id_fkey"
            columns: ["steward_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "field_checkin_events_steward_id_fkey"
            columns: ["steward_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "field_checkin_events_steward_id_fkey"
            columns: ["steward_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "field_checkin_events_steward_id_fkey"
            columns: ["steward_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "field_checkin_events_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: false
            referencedRelation: "shift_timecards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "field_checkin_events_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["timecard_id"]
          },
          {
            foreignKeyName: "field_checkin_events_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: false
            referencedRelation: "v_active_shift_compliance"
            referencedColumns: ["timecard_id"]
          },
          {
            foreignKeyName: "field_checkin_events_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: false
            referencedRelation: "v_client_billing_calc"
            referencedColumns: ["timecard_id"]
          },
          {
            foreignKeyName: "field_checkin_events_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: false
            referencedRelation: "v_shift_payroll_calc"
            referencedColumns: ["timecard_id"]
          },
        ]
      }
      invoice_line_items: {
        Row: {
          description: string
          expense_id: string | null
          id: string
          invoice_id: string
          line_total: number
          line_type: string
          quantity: number
          timecard_id: string | null
          unit_rate: number
          work_date: string | null
        }
        ComputedFields: never
        Insert: {
          description: string
          expense_id?: string | null
          id?: string
          invoice_id: string
          line_total?: number
          line_type: string
          quantity?: number
          timecard_id?: string | null
          unit_rate?: number
          work_date?: string | null
        }
        Update: {
          description?: string
          expense_id?: string | null
          id?: string
          invoice_id?: string
          line_total?: number
          line_type?: string
          quantity?: number
          timecard_id?: string | null
          unit_rate?: number
          work_date?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_invoice_line_expense"
            columns: ["expense_id"]
            isOneToOne: true
            referencedRelation: "project_expenses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_line_items_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_line_items_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: true
            referencedRelation: "shift_timecards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_line_items_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: true
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["timecard_id"]
          },
          {
            foreignKeyName: "invoice_line_items_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: true
            referencedRelation: "v_active_shift_compliance"
            referencedColumns: ["timecard_id"]
          },
          {
            foreignKeyName: "invoice_line_items_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: true
            referencedRelation: "v_client_billing_calc"
            referencedColumns: ["timecard_id"]
          },
          {
            foreignKeyName: "invoice_line_items_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: true
            referencedRelation: "v_shift_payroll_calc"
            referencedColumns: ["timecard_id"]
          },
        ]
      }
      invoices: {
        Row: {
          amount_paid: number
          created_at: string
          created_by: string | null
          customer_id: string
          due_date: string | null
          factored_status: string
          id: string
          invoice_number: string
          issue_date: string
          notes: string | null
          show_id: string
          status: string
          subtotal_auto: number
          subtotal_expenses: number
          subtotal_labor: number
          total_amount: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_paid?: number
          created_at?: string
          created_by?: string | null
          customer_id: string
          due_date?: string | null
          factored_status?: string
          id?: string
          invoice_number: string
          issue_date?: string
          notes?: string | null
          show_id: string
          status?: string
          subtotal_auto?: number
          subtotal_expenses?: number
          subtotal_labor?: number
          total_amount?: number
          updated_at?: string
        }
        Update: {
          amount_paid?: number
          created_at?: string
          created_by?: string | null
          customer_id?: string
          due_date?: string | null
          factored_status?: string
          id?: string
          invoice_number?: string
          issue_date?: string
          notes?: string | null
          show_id?: string
          status?: string
          subtotal_auto?: number
          subtotal_expenses?: number
          subtotal_labor?: number
          total_amount?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoices_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_client_credit_standing"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "invoices_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "invoices_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_dispatch_kpis"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "invoices_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_budget_burn_and_penalties"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "invoices_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_financial_summary"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "invoices_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_training_hours_report"
            referencedColumns: ["show_id"]
          },
        ]
      }
      labor_calls: {
        Row: {
          archived_position_title: string | null
          base_pay_rate: number | null
          call_block_id: string | null
          call_end: string
          call_instructions: string | null
          call_phase: string
          call_start: string
          call_type: string
          cancellation_reason: string | null
          cancelled_at: string | null
          current_wave_number: number
          dispatch_status: string
          dress_code: string | null
          headcount_needed: number
          id: string
          position_id: number | null
          position_title_snapshot: string | null
          published_at: string | null
          published_by: string | null
          rate_sheet_id: string | null
          required_skill_id: number | null
          required_tools: string | null
          resolved_level: number | null
          show_id: string
          swap_cutoff_hours: number
        }
        ComputedFields: never
        Insert: {
          archived_position_title?: string | null
          base_pay_rate?: number | null
          call_block_id?: string | null
          call_end: string
          call_instructions?: string | null
          call_phase: string
          call_start: string
          call_type?: string
          cancellation_reason?: string | null
          cancelled_at?: string | null
          current_wave_number?: number
          dispatch_status?: string
          dress_code?: string | null
          headcount_needed?: number
          id?: string
          position_id?: number | null
          position_title_snapshot?: string | null
          published_at?: string | null
          published_by?: string | null
          rate_sheet_id?: string | null
          required_skill_id?: number | null
          required_tools?: string | null
          resolved_level?: number | null
          show_id: string
          swap_cutoff_hours?: number
        }
        Update: {
          archived_position_title?: string | null
          base_pay_rate?: number | null
          call_block_id?: string | null
          call_end?: string
          call_instructions?: string | null
          call_phase?: string
          call_start?: string
          call_type?: string
          cancellation_reason?: string | null
          cancelled_at?: string | null
          current_wave_number?: number
          dispatch_status?: string
          dress_code?: string | null
          headcount_needed?: number
          id?: string
          position_id?: number | null
          position_title_snapshot?: string | null
          published_at?: string | null
          published_by?: string | null
          rate_sheet_id?: string | null
          required_skill_id?: number | null
          required_tools?: string | null
          resolved_level?: number | null
          show_id?: string
          swap_cutoff_hours?: number
        }
        Relationships: [
          {
            foreignKeyName: "labor_calls_call_block_id_fkey"
            columns: ["call_block_id"]
            isOneToOne: false
            referencedRelation: "call_blocks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "labor_calls_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "labor_calls_rate_sheet_id_fkey"
            columns: ["rate_sheet_id"]
            isOneToOne: false
            referencedRelation: "rate_sheets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "labor_calls_required_skill_id_fkey"
            columns: ["required_skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "labor_calls_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "labor_calls_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "labor_calls_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_dispatch_kpis"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "labor_calls_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_budget_burn_and_penalties"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "labor_calls_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_financial_summary"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "labor_calls_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_training_hours_report"
            referencedColumns: ["show_id"]
          },
        ]
      }
      lookup_billing_units: {
        Row: {
          code: string
          is_active: boolean
          label: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          code: string
          is_active?: boolean
          label: string
          sort_order?: number
        }
        Update: {
          code?: string
          is_active?: boolean
          label?: string
          sort_order?: number
        }
        Relationships: []
      }
      lookup_call_phases: {
        Row: {
          code: string
          default_work_code: string | null
          is_active: boolean
          label: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          code: string
          default_work_code?: string | null
          is_active?: boolean
          label: string
          sort_order?: number
        }
        Update: {
          code?: string
          default_work_code?: string | null
          is_active?: boolean
          label?: string
          sort_order?: number
        }
        Relationships: []
      }
      lookup_dues_standings: {
        Row: {
          blocks_dispatch_when_required: boolean
          code: string
          description: string | null
          is_active: boolean
          label: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          blocks_dispatch_when_required?: boolean
          code: string
          description?: string | null
          is_active?: boolean
          label: string
          sort_order?: number
        }
        Update: {
          blocks_dispatch_when_required?: boolean
          code?: string
          description?: string | null
          is_active?: boolean
          label?: string
          sort_order?: number
        }
        Relationships: []
      }
      lookup_rate_categories: {
        Row: {
          code: string
          is_active: boolean
          label: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          code: string
          is_active?: boolean
          label: string
          sort_order?: number
        }
        Update: {
          code?: string
          is_active?: boolean
          label?: string
          sort_order?: number
        }
        Relationships: []
      }
      lookup_roster_classifications: {
        Row: {
          code: string
          default_is_overhire: boolean
          description: string | null
          dispatch_eligible: boolean
          is_active: boolean
          is_union_member: boolean
          label: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          code: string
          default_is_overhire?: boolean
          description?: string | null
          dispatch_eligible?: boolean
          is_active?: boolean
          is_union_member?: boolean
          label: string
          sort_order?: number
        }
        Update: {
          code?: string
          default_is_overhire?: boolean
          description?: string | null
          dispatch_eligible?: boolean
          is_active?: boolean
          is_union_member?: boolean
          label?: string
          sort_order?: number
        }
        Relationships: []
      }
      master_contracts: {
        Row: {
          annual_increases_json: NonNullable<Json>
          clauses_json: NonNullable<Json>
          contract_end_date: string | null
          contract_start_date: string | null
          created_at: string
          default_rules_json: NonNullable<Json>
          employer_id: string | null
          id: string
          is_test: boolean
          local_id: string | null
          notes: string | null
          pdf_file_name: string | null
          pdf_storage_path: string | null
          raw_text: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          annual_increases_json?: NonNullable<Json>
          clauses_json?: NonNullable<Json>
          contract_end_date?: string | null
          contract_start_date?: string | null
          created_at?: string
          default_rules_json?: NonNullable<Json>
          employer_id?: string | null
          id?: string
          is_test?: boolean
          local_id?: string | null
          notes?: string | null
          pdf_file_name?: string | null
          pdf_storage_path?: string | null
          raw_text?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          annual_increases_json?: NonNullable<Json>
          clauses_json?: NonNullable<Json>
          contract_end_date?: string | null
          contract_start_date?: string | null
          created_at?: string
          default_rules_json?: NonNullable<Json>
          employer_id?: string | null
          id?: string
          is_test?: boolean
          local_id?: string | null
          notes?: string | null
          pdf_file_name?: string | null
          pdf_storage_path?: string | null
          raw_text?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "master_contracts_employer_id_fkey"
            columns: ["employer_id"]
            isOneToOne: false
            referencedRelation: "employers"
            referencedColumns: ["id"]
          },
        ]
      }
      member_dues_ledger: {
        Row: {
          amount_due: number
          amount_paid: number
          created_at: string
          crew_id: string
          due_date: string
          dues_type: string
          id: string
          paid_at: string | null
          payment_method: string | null
          period_label: string
          reference_note: string | null
        }
        ComputedFields: never
        Insert: {
          amount_due: number
          amount_paid?: number
          created_at?: string
          crew_id: string
          due_date: string
          dues_type?: string
          id?: string
          paid_at?: string | null
          payment_method?: string | null
          period_label: string
          reference_note?: string | null
        }
        Update: {
          amount_due?: number
          amount_paid?: number
          created_at?: string
          crew_id?: string
          due_date?: string
          dues_type?: string
          id?: string
          paid_at?: string | null
          payment_method?: string | null
          period_label?: string
          reference_note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "member_dues_ledger_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_dues_ledger_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "member_dues_ledger_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "member_dues_ledger_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "member_dues_ledger_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "member_dues_ledger_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "member_dues_ledger_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
        ]
      }
      org_settings: {
        Row: {
          allow_employee_skill_self_edit: boolean
          badge_monogram: string | null
          cover_sheet_certification_text: string | null
          cover_sheet_payment_instruction: string | null
          created_at: string
          default_call_end_time: string
          default_custom_benefits: NonNullable<Json>
          default_import_rules: string
          default_rules_json: NonNullable<Json>
          enable_all_hands_toggle: boolean
          enable_steward_grid: boolean
          enable_tech_portal: boolean
          enable_union_seniority: boolean
          external_id_label: string | null
          hdr_multiplier: number
          id: string
          job_number_format: string | null
          job_number_seed: number
          local_code: string | null
          local_holidays: string[] | null
          logo_url: string | null
          member_label: string | null
          office_address: string | null
          office_phone: string | null
          officer_name: string | null
          officer_title: string | null
          org_id: string
          org_name: string
          rate_sheet_expiry_alert_days: number
          show_calendar_calls: boolean
          show_cbas_to_dispatch: boolean
          skill_edit_level: string
          ssn_mask_default: boolean
          test_job_prefix: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allow_employee_skill_self_edit?: boolean
          badge_monogram?: string | null
          cover_sheet_certification_text?: string | null
          cover_sheet_payment_instruction?: string | null
          created_at?: string
          default_call_end_time?: string
          default_custom_benefits?: NonNullable<Json>
          default_import_rules?: string
          default_rules_json?: NonNullable<Json>
          enable_all_hands_toggle?: boolean
          enable_steward_grid?: boolean
          enable_tech_portal?: boolean
          enable_union_seniority?: boolean
          external_id_label?: string | null
          hdr_multiplier?: number
          id?: string
          job_number_format?: string | null
          job_number_seed?: number
          local_code?: string | null
          local_holidays?: string[] | null
          logo_url?: string | null
          member_label?: string | null
          office_address?: string | null
          office_phone?: string | null
          officer_name?: string | null
          officer_title?: string | null
          org_id?: string
          org_name?: string
          rate_sheet_expiry_alert_days?: number
          show_calendar_calls?: boolean
          show_cbas_to_dispatch?: boolean
          skill_edit_level?: string
          ssn_mask_default?: boolean
          test_job_prefix?: string
          updated_at?: string
        }
        Update: {
          allow_employee_skill_self_edit?: boolean
          badge_monogram?: string | null
          cover_sheet_certification_text?: string | null
          cover_sheet_payment_instruction?: string | null
          created_at?: string
          default_call_end_time?: string
          default_custom_benefits?: NonNullable<Json>
          default_import_rules?: string
          default_rules_json?: NonNullable<Json>
          enable_all_hands_toggle?: boolean
          enable_steward_grid?: boolean
          enable_tech_portal?: boolean
          enable_union_seniority?: boolean
          external_id_label?: string | null
          hdr_multiplier?: number
          id?: string
          job_number_format?: string | null
          job_number_seed?: number
          local_code?: string | null
          local_holidays?: string[] | null
          logo_url?: string | null
          member_label?: string | null
          office_address?: string | null
          office_phone?: string | null
          officer_name?: string | null
          officer_title?: string | null
          org_id?: string
          org_name?: string
          rate_sheet_expiry_alert_days?: number
          show_calendar_calls?: boolean
          show_cbas_to_dispatch?: boolean
          skill_edit_level?: string
          ssn_mask_default?: boolean
          test_job_prefix?: string
          updated_at?: string
        }
        Relationships: []
      }
      payroll_export_batches: {
        Row: {
          created_at: string
          employer_id: string
          export_format: string
          exported_by: string | null
          file_checksum: string | null
          id: string
          period_end: string
          period_start: string
          record_count: number
          status: string
          total_fringes: number
          total_gross_pay: number
          total_hours: number
          void_reason: string | null
          voided_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employer_id: string
          export_format?: string
          exported_by?: string | null
          file_checksum?: string | null
          id?: string
          period_end: string
          period_start: string
          record_count?: number
          status?: string
          total_fringes?: number
          total_gross_pay?: number
          total_hours?: number
          void_reason?: string | null
          voided_at?: string | null
        }
        Update: {
          created_at?: string
          employer_id?: string
          export_format?: string
          exported_by?: string | null
          file_checksum?: string | null
          id?: string
          period_end?: string
          period_start?: string
          record_count?: number
          status?: string
          total_fringes?: number
          total_gross_pay?: number
          total_hours?: number
          void_reason?: string | null
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payroll_export_batches_employer_id_fkey"
            columns: ["employer_id"]
            isOneToOne: false
            referencedRelation: "employers"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_export_items: {
        Row: {
          batch_id: string
          created_at: string
          exported_payload: NonNullable<Json>
          id: string
          ledger_id: string
          timecard_id: string
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          created_at?: string
          exported_payload?: NonNullable<Json>
          id?: string
          ledger_id: string
          timecard_id: string
        }
        Update: {
          batch_id?: string
          created_at?: string
          exported_payload?: NonNullable<Json>
          id?: string
          ledger_id?: string
          timecard_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payroll_export_items_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "payroll_export_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_export_items_ledger_id_fkey"
            columns: ["ledger_id"]
            isOneToOne: true
            referencedRelation: "shift_payout_ledger"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_export_items_ledger_id_fkey"
            columns: ["ledger_id"]
            isOneToOne: true
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["ledger_id"]
          },
          {
            foreignKeyName: "payroll_export_items_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: false
            referencedRelation: "shift_timecards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_export_items_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["timecard_id"]
          },
          {
            foreignKeyName: "payroll_export_items_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: false
            referencedRelation: "v_active_shift_compliance"
            referencedColumns: ["timecard_id"]
          },
          {
            foreignKeyName: "payroll_export_items_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: false
            referencedRelation: "v_client_billing_calc"
            referencedColumns: ["timecard_id"]
          },
          {
            foreignKeyName: "payroll_export_items_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: false
            referencedRelation: "v_shift_payroll_calc"
            referencedColumns: ["timecard_id"]
          },
        ]
      }
      pdf_rate_sheet_imports: {
        Row: {
          contract_id: string
          created_at: string
          effective_end: string | null
          effective_start: string
          file_sha256: string | null
          id: string
          notes: string | null
          parser_model: string | null
          raw_extracted_json: NonNullable<Json>
          reviewed_at: string | null
          reviewed_by: string | null
          source_filename: string
          status: string
          storage_path: string | null
          updated_at: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          contract_id: string
          created_at?: string
          effective_end?: string | null
          effective_start: string
          file_sha256?: string | null
          id?: string
          notes?: string | null
          parser_model?: string | null
          raw_extracted_json?: NonNullable<Json>
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_filename: string
          status?: string
          storage_path?: string | null
          updated_at?: string
          uploaded_by?: string | null
        }
        Update: {
          contract_id?: string
          created_at?: string
          effective_end?: string | null
          effective_start?: string
          file_sha256?: string | null
          id?: string
          notes?: string | null
          parser_model?: string | null
          raw_extracted_json?: NonNullable<Json>
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_filename?: string
          status?: string
          storage_path?: string | null
          updated_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pdf_rate_sheet_imports_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      pdf_rate_sheet_line_mappings: {
        Row: {
          applied_contract_rate_id: string | null
          confidence_score: number | null
          created_at: string
          id: string
          import_id: string
          mapped_amount: number
          mapped_bill_amount: number | null
          mapped_billing_unit: string
          mapped_level_number: number | null
          mapped_rate_category: string
          mapped_rate_code: string
          mapped_rate_name: string
          mapping_status: string
          raw_pdf_label: string
          raw_pdf_rate_text: string | null
        }
        ComputedFields: never
        Insert: {
          applied_contract_rate_id?: string | null
          confidence_score?: number | null
          created_at?: string
          id?: string
          import_id: string
          mapped_amount: number
          mapped_bill_amount?: number | null
          mapped_billing_unit?: string
          mapped_level_number?: number | null
          mapped_rate_category?: string
          mapped_rate_code: string
          mapped_rate_name: string
          mapping_status?: string
          raw_pdf_label: string
          raw_pdf_rate_text?: string | null
        }
        Update: {
          applied_contract_rate_id?: string | null
          confidence_score?: number | null
          created_at?: string
          id?: string
          import_id?: string
          mapped_amount?: number
          mapped_bill_amount?: number | null
          mapped_billing_unit?: string
          mapped_level_number?: number | null
          mapped_rate_category?: string
          mapped_rate_code?: string
          mapped_rate_name?: string
          mapping_status?: string
          raw_pdf_label?: string
          raw_pdf_rate_text?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pdf_rate_sheet_line_mappings_applied_contract_rate_id_fkey"
            columns: ["applied_contract_rate_id"]
            isOneToOne: false
            referencedRelation: "contract_rates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pdf_rate_sheet_line_mappings_import_id_fkey"
            columns: ["import_id"]
            isOneToOne: false
            referencedRelation: "pdf_rate_sheet_imports"
            referencedColumns: ["id"]
          },
        ]
      }
      positions: {
        Row: {
          certifications_req: string | null
          default_level: number
          department: string
          id: number
          is_active: boolean | null
          legacy_access_id: number | null
          level_number: number
          position_code: string
          position_title: string
          skill_display_priority: number
          skill_id: number | null
          skills_req: string | null
        }
        ComputedFields: never
        Insert: {
          certifications_req?: string | null
          default_level?: number
          department?: string
          id?: number
          is_active?: boolean | null
          legacy_access_id?: number | null
          level_number: number
          position_code: string
          position_title: string
          skill_display_priority?: number
          skill_id?: number | null
          skills_req?: string | null
        }
        Update: {
          certifications_req?: string | null
          default_level?: number
          department?: string
          id?: number
          is_active?: boolean | null
          legacy_access_id?: number | null
          level_number?: number
          position_code?: string
          position_title?: string
          skill_display_priority?: number
          skill_id?: number | null
          skills_req?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "positions_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      project_expenses: {
        Row: {
          amount: number
          created_at: string
          crew_id: string | null
          description: string | null
          expense_code: string | null
          expense_date: string | null
          id: string
          is_billable_to_client: boolean
          legacy_access_id: number | null
          show_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          created_at?: string
          crew_id?: string | null
          description?: string | null
          expense_code?: string | null
          expense_date?: string | null
          id?: string
          is_billable_to_client?: boolean
          legacy_access_id?: number | null
          show_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          crew_id?: string | null
          description?: string | null
          expense_code?: string | null
          expense_date?: string | null
          id?: string
          is_billable_to_client?: boolean
          legacy_access_id?: number | null
          show_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_expenses_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_expenses_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "project_expenses_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "project_expenses_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "project_expenses_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "project_expenses_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "project_expenses_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "project_expenses_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_expenses_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "project_expenses_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_dispatch_kpis"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "project_expenses_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_budget_burn_and_penalties"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "project_expenses_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_financial_summary"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "project_expenses_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_training_hours_report"
            referencedColumns: ["show_id"]
          },
        ]
      }
      project_payments: {
        Row: {
          created_at: string
          id: string
          invoice_id: string | null
          legacy_access_id: number | null
          payment_amount: number
          payment_date: string | null
          payment_method: string | null
          reference_note: string | null
          show_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          invoice_id?: string | null
          legacy_access_id?: number | null
          payment_amount?: number
          payment_date?: string | null
          payment_method?: string | null
          reference_note?: string | null
          show_id: string
        }
        Update: {
          created_at?: string
          id?: string
          invoice_id?: string | null
          legacy_access_id?: number | null
          payment_amount?: number
          payment_date?: string | null
          payment_method?: string | null
          reference_note?: string | null
          show_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_payments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_payments_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_payments_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "project_payments_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_dispatch_kpis"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "project_payments_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_budget_burn_and_penalties"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "project_payments_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_financial_summary"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "project_payments_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_training_hours_report"
            referencedColumns: ["show_id"]
          },
        ]
      }
      project_types: {
        Row: {
          id: number
          legacy_access_id: number | null
          project_type: string
        }
        ComputedFields: never
        Insert: {
          id?: number
          legacy_access_id?: number | null
          project_type: string
        }
        Update: {
          id?: number
          legacy_access_id?: number | null
          project_type?: string
        }
        Relationships: []
      }
      rate_sheet_levels: {
        Row: {
          hourly_rate: number
          id: string
          label: string
          level_num: number
          rate_sheet_id: string
          show_call_rate: number
          turnaround_dt: number | null
          turnaround_ot: number | null
          turnaround_st: number | null
        }
        ComputedFields: never
        Insert: {
          hourly_rate?: number
          id?: string
          label: string
          level_num: number
          rate_sheet_id: string
          show_call_rate?: number
          turnaround_dt?: never
          turnaround_ot?: never
          turnaround_st?: never
        }
        Update: {
          hourly_rate?: number
          id?: string
          label?: string
          level_num?: number
          rate_sheet_id?: string
          show_call_rate?: number
          turnaround_dt?: never
          turnaround_ot?: never
          turnaround_st?: never
        }
        Relationships: [
          {
            foreignKeyName: "rate_sheet_levels_rate_sheet_id_fkey"
            columns: ["rate_sheet_id"]
            isOneToOne: false
            referencedRelation: "rate_sheets"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_sheet_position_overrides: {
        Row: {
          id: string
          override_hourly_rate: number | null
          override_level: number
          position_id: number
          rate_sheet_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          override_hourly_rate?: number | null
          override_level: number
          position_id: number
          rate_sheet_id: string
        }
        Update: {
          id?: string
          override_hourly_rate?: number | null
          override_level?: number
          position_id?: number
          rate_sheet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rate_sheet_position_overrides_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_sheet_position_overrides_rate_sheet_id_fkey"
            columns: ["rate_sheet_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_sheets: {
        Row: {
          all_hands_enabled: boolean
          all_hands_ignored_position_ids: number[]
          all_hands_level: number
          all_hands_position_id: number | null
          attachment_urls: string[]
          cba_rules: NonNullable<Json>
          collapse_l2_to_all_hands: boolean | null
          created_at: string
          default_billing_mode: string | null
          dues_pct: number
          effective_end: string
          effective_start: string
          employer_id: string | null
          health_welfare_pct: number
          id: string
          import_rules: string | null
          is_active: boolean
          legacy_access_rate_id: number | null
          min_call_hours: number
          name: string
          notes: string | null
          org_id: string
          record_prem_hours: number
          retirement_pct: number
          special_rate: number
          split_by_room_silo: boolean | null
          ta_rate_spec: number
          ta_rate1: number
          training_fund_pct: number
          vacation_pct: number
        }
        ComputedFields: never
        Insert: {
          all_hands_enabled?: boolean
          all_hands_ignored_position_ids?: number[]
          all_hands_level?: number
          all_hands_position_id?: number | null
          attachment_urls?: string[]
          cba_rules?: NonNullable<Json>
          collapse_l2_to_all_hands?: boolean | null
          created_at?: string
          default_billing_mode?: string | null
          dues_pct?: number
          effective_end: string
          effective_start: string
          employer_id?: string | null
          health_welfare_pct?: number
          id?: string
          import_rules?: string | null
          is_active?: boolean
          legacy_access_rate_id?: number | null
          min_call_hours?: number
          name: string
          notes?: string | null
          org_id?: string
          record_prem_hours?: number
          retirement_pct?: number
          special_rate?: number
          split_by_room_silo?: boolean | null
          ta_rate_spec?: number
          ta_rate1?: number
          training_fund_pct?: number
          vacation_pct?: number
        }
        Update: {
          all_hands_enabled?: boolean
          all_hands_ignored_position_ids?: number[]
          all_hands_level?: number
          all_hands_position_id?: number | null
          attachment_urls?: string[]
          cba_rules?: NonNullable<Json>
          collapse_l2_to_all_hands?: boolean | null
          created_at?: string
          default_billing_mode?: string | null
          dues_pct?: number
          effective_end?: string
          effective_start?: string
          employer_id?: string | null
          health_welfare_pct?: number
          id?: string
          import_rules?: string | null
          is_active?: boolean
          legacy_access_rate_id?: number | null
          min_call_hours?: number
          name?: string
          notes?: string | null
          org_id?: string
          record_prem_hours?: number
          retirement_pct?: number
          special_rate?: number
          split_by_room_silo?: boolean | null
          ta_rate_spec?: number
          ta_rate1?: number
          training_fund_pct?: number
          vacation_pct?: number
        }
        Relationships: [
          {
            foreignKeyName: "rate_sheets_all_hands_position_id_fkey"
            columns: ["all_hands_position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_sheets_employer_id_fkey"
            columns: ["employer_id"]
            isOneToOne: false
            referencedRelation: "employers"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_filters: {
        Row: {
          created_at: string
          filter_name: string
          filter_payload: NonNullable<Json>
          id: string
          is_shared: boolean
          owner_crew_id: string | null
          scope: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          filter_name: string
          filter_payload?: NonNullable<Json>
          id?: string
          is_shared?: boolean
          owner_crew_id?: string | null
          scope?: string
        }
        Update: {
          created_at?: string
          filter_name?: string
          filter_payload?: NonNullable<Json>
          id?: string
          is_shared?: boolean
          owner_crew_id?: string | null
          scope?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_filters_owner_crew_id_fkey"
            columns: ["owner_crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_filters_owner_crew_id_fkey"
            columns: ["owner_crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "saved_filters_owner_crew_id_fkey"
            columns: ["owner_crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "saved_filters_owner_crew_id_fkey"
            columns: ["owner_crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "saved_filters_owner_crew_id_fkey"
            columns: ["owner_crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "saved_filters_owner_crew_id_fkey"
            columns: ["owner_crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "saved_filters_owner_crew_id_fkey"
            columns: ["owner_crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
        ]
      }
      schedule_sheet_import_rows: {
        Row: {
          call_end: string | null
          call_instructions: string | null
          call_phase: string
          call_start: string | null
          created_at: string
          dress_code: string | null
          employer_name_raw: string | null
          headcount_needed: number
          id: string
          import_id: string
          job_number_raw: string | null
          mapping_status: string
          matched_call_id: string | null
          matched_employer_id: string | null
          matched_show_id: string | null
          position_id: number | null
          project_name_raw: string | null
          raw_source_text: string | null
          required_skill_id: number | null
          required_tools: string | null
          row_number: number
          show_end_date: string | null
          show_start_date: string | null
          validation_error: string | null
        }
        ComputedFields: never
        Insert: {
          call_end?: string | null
          call_instructions?: string | null
          call_phase?: string
          call_start?: string | null
          created_at?: string
          dress_code?: string | null
          employer_name_raw?: string | null
          headcount_needed?: number
          id?: string
          import_id: string
          job_number_raw?: string | null
          mapping_status?: string
          matched_call_id?: string | null
          matched_employer_id?: string | null
          matched_show_id?: string | null
          position_id?: number | null
          project_name_raw?: string | null
          raw_source_text?: string | null
          required_skill_id?: number | null
          required_tools?: string | null
          row_number: number
          show_end_date?: string | null
          show_start_date?: string | null
          validation_error?: string | null
        }
        Update: {
          call_end?: string | null
          call_instructions?: string | null
          call_phase?: string
          call_start?: string | null
          created_at?: string
          dress_code?: string | null
          employer_name_raw?: string | null
          headcount_needed?: number
          id?: string
          import_id?: string
          job_number_raw?: string | null
          mapping_status?: string
          matched_call_id?: string | null
          matched_employer_id?: string | null
          matched_show_id?: string | null
          position_id?: number | null
          project_name_raw?: string | null
          raw_source_text?: string | null
          required_skill_id?: number | null
          required_tools?: string | null
          row_number?: number
          show_end_date?: string | null
          show_start_date?: string | null
          validation_error?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "schedule_sheet_import_rows_import_id_fkey"
            columns: ["import_id"]
            isOneToOne: false
            referencedRelation: "schedule_sheet_imports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_sheet_import_rows_matched_call_id_fkey"
            columns: ["matched_call_id"]
            isOneToOne: false
            referencedRelation: "labor_calls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_sheet_import_rows_matched_call_id_fkey"
            columns: ["matched_call_id"]
            isOneToOne: false
            referencedRelation: "v_crew_call_sheet"
            referencedColumns: ["call_id"]
          },
          {
            foreignKeyName: "schedule_sheet_import_rows_matched_employer_id_fkey"
            columns: ["matched_employer_id"]
            isOneToOne: false
            referencedRelation: "employers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_sheet_import_rows_matched_show_id_fkey"
            columns: ["matched_show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_sheet_import_rows_matched_show_id_fkey"
            columns: ["matched_show_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "schedule_sheet_import_rows_matched_show_id_fkey"
            columns: ["matched_show_id"]
            isOneToOne: false
            referencedRelation: "v_dispatch_kpis"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "schedule_sheet_import_rows_matched_show_id_fkey"
            columns: ["matched_show_id"]
            isOneToOne: false
            referencedRelation: "v_show_budget_burn_and_penalties"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "schedule_sheet_import_rows_matched_show_id_fkey"
            columns: ["matched_show_id"]
            isOneToOne: false
            referencedRelation: "v_show_financial_summary"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "schedule_sheet_import_rows_matched_show_id_fkey"
            columns: ["matched_show_id"]
            isOneToOne: false
            referencedRelation: "v_training_hours_report"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "schedule_sheet_import_rows_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_sheet_import_rows_required_skill_id_fkey"
            columns: ["required_skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      schedule_sheet_imports: {
        Row: {
          created_at: string
          default_contract_id: string | null
          default_customer_id: string | null
          default_employer_id: string | null
          default_timezone: string
          default_venue_id: string | null
          file_format: string
          file_sha256: string | null
          id: string
          notes: string | null
          raw_rows_json: NonNullable<Json>
          reviewed_at: string | null
          reviewed_by: string | null
          source_filename: string
          status: string
          storage_path: string | null
          updated_at: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          default_contract_id?: string | null
          default_customer_id?: string | null
          default_employer_id?: string | null
          default_timezone?: string
          default_venue_id?: string | null
          file_format?: string
          file_sha256?: string | null
          id?: string
          notes?: string | null
          raw_rows_json?: NonNullable<Json>
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_filename: string
          status?: string
          storage_path?: string | null
          updated_at?: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          default_contract_id?: string | null
          default_customer_id?: string | null
          default_employer_id?: string | null
          default_timezone?: string
          default_venue_id?: string | null
          file_format?: string
          file_sha256?: string | null
          id?: string
          notes?: string | null
          raw_rows_json?: NonNullable<Json>
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_filename?: string
          status?: string
          storage_path?: string | null
          updated_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "schedule_sheet_imports_default_contract_id_fkey"
            columns: ["default_contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_sheet_imports_default_customer_id_fkey"
            columns: ["default_customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_sheet_imports_default_customer_id_fkey"
            columns: ["default_customer_id"]
            isOneToOne: false
            referencedRelation: "v_client_credit_standing"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "schedule_sheet_imports_default_employer_id_fkey"
            columns: ["default_employer_id"]
            isOneToOne: false
            referencedRelation: "employers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_sheet_imports_default_venue_id_fkey"
            columns: ["default_venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      schema_migrations: {
        Row: {
          applied_at: string
          description: string
          version: string
        }
        ComputedFields: never
        Insert: {
          applied_at?: string
          description: string
          version: string
        }
        Update: {
          applied_at?: string
          description?: string
          version?: string
        }
        Relationships: []
      }
      security_audit_logs: {
        Row: {
          action: string
          actor_crew_id: string | null
          created_at: string
          details: NonNullable<Json>
          id: string
          target_crew_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_crew_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          target_crew_id?: string | null
        }
        Update: {
          action?: string
          actor_crew_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          target_crew_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "security_audit_logs_actor_crew_id_fkey"
            columns: ["actor_crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "security_audit_logs_actor_crew_id_fkey"
            columns: ["actor_crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "security_audit_logs_actor_crew_id_fkey"
            columns: ["actor_crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "security_audit_logs_actor_crew_id_fkey"
            columns: ["actor_crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "security_audit_logs_actor_crew_id_fkey"
            columns: ["actor_crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "security_audit_logs_actor_crew_id_fkey"
            columns: ["actor_crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "security_audit_logs_actor_crew_id_fkey"
            columns: ["actor_crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "security_audit_logs_target_crew_id_fkey"
            columns: ["target_crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "security_audit_logs_target_crew_id_fkey"
            columns: ["target_crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "security_audit_logs_target_crew_id_fkey"
            columns: ["target_crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "security_audit_logs_target_crew_id_fkey"
            columns: ["target_crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "security_audit_logs_target_crew_id_fkey"
            columns: ["target_crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "security_audit_logs_target_crew_id_fkey"
            columns: ["target_crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "security_audit_logs_target_crew_id_fkey"
            columns: ["target_crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
        ]
      }
      shift_payout_ledger: {
        Row: {
          auto_allowance_tot: number
          c_subtotal: number
          classification: Database["public"]["Enums"]["worker_classification"]
          client_bill_amount: number
          dues_amount: number
          external_transfer_id: string | null
          flex_amount: number
          gross_pay_amount: number
          id: string
          payout_status: string
          per_diem_and_lodging_tot: number
          processed_at: string | null
          ret_401k_amount: number
          timecard_id: string
          training_fund_amount: number
          vac_tot: number
        }
        ComputedFields: never
        Insert: {
          auto_allowance_tot?: number
          c_subtotal?: number
          classification?: Database["public"]["Enums"]["worker_classification"]
          client_bill_amount?: number
          dues_amount?: number
          external_transfer_id?: string | null
          flex_amount?: number
          gross_pay_amount?: number
          id?: string
          payout_status?: string
          per_diem_and_lodging_tot?: number
          processed_at?: string | null
          ret_401k_amount?: number
          timecard_id: string
          training_fund_amount?: number
          vac_tot?: number
        }
        Update: {
          auto_allowance_tot?: number
          c_subtotal?: number
          classification?: Database["public"]["Enums"]["worker_classification"]
          client_bill_amount?: number
          dues_amount?: number
          external_transfer_id?: string | null
          flex_amount?: number
          gross_pay_amount?: number
          id?: string
          payout_status?: string
          per_diem_and_lodging_tot?: number
          processed_at?: string | null
          ret_401k_amount?: number
          timecard_id?: string
          training_fund_amount?: number
          vac_tot?: number
        }
        Relationships: [
          {
            foreignKeyName: "shift_payout_ledger_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: true
            referencedRelation: "shift_timecards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_payout_ledger_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: true
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["timecard_id"]
          },
          {
            foreignKeyName: "shift_payout_ledger_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: true
            referencedRelation: "v_active_shift_compliance"
            referencedColumns: ["timecard_id"]
          },
          {
            foreignKeyName: "shift_payout_ledger_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: true
            referencedRelation: "v_client_billing_calc"
            referencedColumns: ["timecard_id"]
          },
          {
            foreignKeyName: "shift_payout_ledger_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: true
            referencedRelation: "v_shift_payroll_calc"
            referencedColumns: ["timecard_id"]
          },
        ]
      }
      shift_timecards: {
        Row: {
          actual_in: string | null
          actual_out: string | null
          applied_auto_rate: number | null
          applied_auto_unit: string | null
          applied_base_rate: number | null
          applied_bill_rate: number | null
          auto_rate_id: string | null
          auto_units: number
          billable_hours: number | null
          call_assignment_id: string | null
          cancel_min_hours: number
          created_at: string
          crew_id: string
          dt_hours: number
          employer_id: string | null
          hdt_hours: number
          held_at: string | null
          hold_reason: string | null
          id: string
          is_on_hold: boolean
          job_notes: string | null
          legacy_access_id: number | null
          lodging_reimbursement: number
          meal_end: string | null
          meal_start: string | null
          meals: number
          mp_hours: number
          num_ext_shows: number
          num_show_calls: number
          ot_hours: number
          per_diem_amount: number
          position_id: number | null
          position_title_snapshot: string | null
          rate_override: number | null
          rec_prem_hours: number
          rec_spec_rate: number
          scheduled_start: string | null
          show_call_rate_override: number | null
          show_call_spec_amount: number
          show_id: string
          special_rate: number
          special_rate_hours: number
          st_hours: number
          status: string
          steward_id: string | null
          steward_signed_at: string | null
          ta_rate_spec: number
          ta_rate1: number
          ta_rate1_hours: number
          ta_spec_amount: number
          turnaround_approved: boolean
          turnaround_waived: boolean
          updated_at: string
          work_code: string | null
          work_date: string
        }
        ComputedFields: never
        Insert: {
          actual_in?: string | null
          actual_out?: string | null
          applied_auto_rate?: number | null
          applied_auto_unit?: string | null
          applied_base_rate?: number | null
          applied_bill_rate?: number | null
          auto_rate_id?: string | null
          auto_units?: number
          billable_hours?: number | null
          call_assignment_id?: string | null
          cancel_min_hours?: number
          created_at?: string
          crew_id: string
          dt_hours?: number
          employer_id?: string | null
          hdt_hours?: number
          held_at?: string | null
          hold_reason?: string | null
          id?: string
          is_on_hold?: boolean
          job_notes?: string | null
          legacy_access_id?: number | null
          lodging_reimbursement?: number
          meal_end?: string | null
          meal_start?: string | null
          meals?: number
          mp_hours?: number
          num_ext_shows?: number
          num_show_calls?: number
          ot_hours?: number
          per_diem_amount?: number
          position_id?: number | null
          position_title_snapshot?: string | null
          rate_override?: number | null
          rec_prem_hours?: number
          rec_spec_rate?: number
          scheduled_start?: string | null
          show_call_rate_override?: number | null
          show_call_spec_amount?: number
          show_id: string
          special_rate?: number
          special_rate_hours?: number
          st_hours?: number
          status?: string
          steward_id?: string | null
          steward_signed_at?: string | null
          ta_rate_spec?: number
          ta_rate1?: number
          ta_rate1_hours?: number
          ta_spec_amount?: number
          turnaround_approved?: boolean
          turnaround_waived?: boolean
          updated_at?: string
          work_code?: string | null
          work_date: string
        }
        Update: {
          actual_in?: string | null
          actual_out?: string | null
          applied_auto_rate?: number | null
          applied_auto_unit?: string | null
          applied_base_rate?: number | null
          applied_bill_rate?: number | null
          auto_rate_id?: string | null
          auto_units?: number
          billable_hours?: number | null
          call_assignment_id?: string | null
          cancel_min_hours?: number
          created_at?: string
          crew_id?: string
          dt_hours?: number
          employer_id?: string | null
          hdt_hours?: number
          held_at?: string | null
          hold_reason?: string | null
          id?: string
          is_on_hold?: boolean
          job_notes?: string | null
          legacy_access_id?: number | null
          lodging_reimbursement?: number
          meal_end?: string | null
          meal_start?: string | null
          meals?: number
          mp_hours?: number
          num_ext_shows?: number
          num_show_calls?: number
          ot_hours?: number
          per_diem_amount?: number
          position_id?: number | null
          position_title_snapshot?: string | null
          rate_override?: number | null
          rec_prem_hours?: number
          rec_spec_rate?: number
          scheduled_start?: string | null
          show_call_rate_override?: number | null
          show_call_spec_amount?: number
          show_id?: string
          special_rate?: number
          special_rate_hours?: number
          st_hours?: number
          status?: string
          steward_id?: string | null
          steward_signed_at?: string | null
          ta_rate_spec?: number
          ta_rate1?: number
          ta_rate1_hours?: number
          ta_spec_amount?: number
          turnaround_approved?: boolean
          turnaround_waived?: boolean
          updated_at?: string
          work_code?: string | null
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "shift_timecards_auto_rate_id_fkey"
            columns: ["auto_rate_id"]
            isOneToOne: false
            referencedRelation: "contract_rates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_timecards_call_assignment_id_fkey"
            columns: ["call_assignment_id"]
            isOneToOne: false
            referencedRelation: "call_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_employer_id_fkey"
            columns: ["employer_id"]
            isOneToOne: false
            referencedRelation: "employers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_timecards_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_dispatch_kpis"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_budget_burn_and_penalties"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_financial_summary"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_training_hours_report"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "shift_timecards_steward_id_fkey"
            columns: ["steward_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_timecards_steward_id_fkey"
            columns: ["steward_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "shift_timecards_steward_id_fkey"
            columns: ["steward_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "shift_timecards_steward_id_fkey"
            columns: ["steward_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_steward_id_fkey"
            columns: ["steward_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_steward_id_fkey"
            columns: ["steward_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_steward_id_fkey"
            columns: ["steward_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
        ]
      }
      show_contacts: {
        Row: {
          contact_id: string
          role_label: string | null
          show_id: string
        }
        ComputedFields: never
        Insert: {
          contact_id: string
          role_label?: string | null
          show_id: string
        }
        Update: {
          contact_id?: string
          role_label?: string | null
          show_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "show_contacts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_contacts_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_contacts_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "show_contacts_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_dispatch_kpis"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "show_contacts_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_budget_burn_and_penalties"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "show_contacts_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_financial_summary"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "show_contacts_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_training_hours_report"
            referencedColumns: ["show_id"]
          },
        ]
      }
      show_gear_checkouts: {
        Row: {
          call_id: string | null
          checked_out_at: string
          checked_out_by: string | null
          condition_on_return: string | null
          crew_id: string
          id: string
          item_code: string
          item_description: string
          notes: string | null
          quantity: number
          returned_at: string | null
          returned_to: string | null
          show_id: string
        }
        ComputedFields: never
        Insert: {
          call_id?: string | null
          checked_out_at?: string
          checked_out_by?: string | null
          condition_on_return?: string | null
          crew_id: string
          id?: string
          item_code: string
          item_description: string
          notes?: string | null
          quantity?: number
          returned_at?: string | null
          returned_to?: string | null
          show_id: string
        }
        Update: {
          call_id?: string | null
          checked_out_at?: string
          checked_out_by?: string | null
          condition_on_return?: string | null
          crew_id?: string
          id?: string
          item_code?: string
          item_description?: string
          notes?: string | null
          quantity?: number
          returned_at?: string | null
          returned_to?: string | null
          show_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "show_gear_checkouts_call_id_fkey"
            columns: ["call_id"]
            isOneToOne: false
            referencedRelation: "labor_calls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_gear_checkouts_call_id_fkey"
            columns: ["call_id"]
            isOneToOne: false
            referencedRelation: "v_crew_call_sheet"
            referencedColumns: ["call_id"]
          },
          {
            foreignKeyName: "show_gear_checkouts_checked_out_by_fkey"
            columns: ["checked_out_by"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_gear_checkouts_checked_out_by_fkey"
            columns: ["checked_out_by"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "show_gear_checkouts_checked_out_by_fkey"
            columns: ["checked_out_by"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "show_gear_checkouts_checked_out_by_fkey"
            columns: ["checked_out_by"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "show_gear_checkouts_checked_out_by_fkey"
            columns: ["checked_out_by"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "show_gear_checkouts_checked_out_by_fkey"
            columns: ["checked_out_by"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "show_gear_checkouts_checked_out_by_fkey"
            columns: ["checked_out_by"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "show_gear_checkouts_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_gear_checkouts_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "show_gear_checkouts_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "show_gear_checkouts_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "show_gear_checkouts_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "show_gear_checkouts_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "show_gear_checkouts_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "show_gear_checkouts_returned_to_fkey"
            columns: ["returned_to"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_gear_checkouts_returned_to_fkey"
            columns: ["returned_to"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "show_gear_checkouts_returned_to_fkey"
            columns: ["returned_to"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "show_gear_checkouts_returned_to_fkey"
            columns: ["returned_to"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "show_gear_checkouts_returned_to_fkey"
            columns: ["returned_to"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "show_gear_checkouts_returned_to_fkey"
            columns: ["returned_to"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "show_gear_checkouts_returned_to_fkey"
            columns: ["returned_to"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "show_gear_checkouts_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_gear_checkouts_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "show_gear_checkouts_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_dispatch_kpis"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "show_gear_checkouts_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_budget_burn_and_penalties"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "show_gear_checkouts_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_financial_summary"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "show_gear_checkouts_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_training_hours_report"
            referencedColumns: ["show_id"]
          },
        ]
      }
      show_messages: {
        Row: {
          attachment_url: string | null
          body: string
          call_id: string | null
          created_at: string
          id: string
          is_pinned_announcement: boolean
          sender_crew_id: string
          show_id: string
        }
        ComputedFields: never
        Insert: {
          attachment_url?: string | null
          body: string
          call_id?: string | null
          created_at?: string
          id?: string
          is_pinned_announcement?: boolean
          sender_crew_id: string
          show_id: string
        }
        Update: {
          attachment_url?: string | null
          body?: string
          call_id?: string | null
          created_at?: string
          id?: string
          is_pinned_announcement?: boolean
          sender_crew_id?: string
          show_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "show_messages_call_id_fkey"
            columns: ["call_id"]
            isOneToOne: false
            referencedRelation: "labor_calls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_messages_call_id_fkey"
            columns: ["call_id"]
            isOneToOne: false
            referencedRelation: "v_crew_call_sheet"
            referencedColumns: ["call_id"]
          },
          {
            foreignKeyName: "show_messages_sender_crew_id_fkey"
            columns: ["sender_crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_messages_sender_crew_id_fkey"
            columns: ["sender_crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "show_messages_sender_crew_id_fkey"
            columns: ["sender_crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "show_messages_sender_crew_id_fkey"
            columns: ["sender_crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "show_messages_sender_crew_id_fkey"
            columns: ["sender_crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "show_messages_sender_crew_id_fkey"
            columns: ["sender_crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "show_messages_sender_crew_id_fkey"
            columns: ["sender_crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "show_messages_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_messages_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "show_messages_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_dispatch_kpis"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "show_messages_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_budget_burn_and_penalties"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "show_messages_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_financial_summary"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "show_messages_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_training_hours_report"
            referencedColumns: ["show_id"]
          },
        ]
      }
      show_wishlists: {
        Row: {
          auth_user_id: string | null
          created_at: string
          crew_id: string | null
          id: string
          show_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auth_user_id?: string | null
          created_at?: string
          crew_id?: string | null
          id?: string
          show_id: string
          status: string
          updated_at?: string
        }
        Update: {
          auth_user_id?: string | null
          created_at?: string
          crew_id?: string | null
          id?: string
          show_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "show_wishlists_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_wishlists_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "show_wishlists_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "show_wishlists_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "show_wishlists_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "show_wishlists_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "show_wishlists_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "show_wishlists_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_wishlists_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "show_wishlists_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_dispatch_kpis"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "show_wishlists_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_budget_burn_and_penalties"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "show_wishlists_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_financial_summary"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "show_wishlists_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_training_hours_report"
            referencedColumns: ["show_id"]
          },
        ]
      }
      shows: {
        Row: {
          budget: number | null
          category: string | null
          contract_id: string | null
          created_at: string
          customer_id: string | null
          dispatch_notes: string | null
          emp_job_number: string | null
          employer_id: string | null
          end_date: string
          event_id_p1: string | null
          event_id_p2: string | null
          event_series: string | null
          id: string
          job_number: string | null
          legacy_access_id: number | null
          master_contract_id: string | null
          notes: string | null
          onsite_contact_name: string | null
          onsite_contact_phone: string | null
          owner_steward_id: string | null
          pay_end_1: string | null
          pay_end_2: string | null
          pay_start_1: string | null
          pay_start_2: string | null
          payroll_company_id: string | null
          payroll_periods: Json | null
          pdf_file_name: string | null
          pdf_storage_path: string | null
          pipeline_stage: string
          po_number: number | null
          ppe_gear_notes: string | null
          priority: string | null
          project_name: string
          project_type_id: number | null
          rate_sheet_id: string | null
          report_col_labels: Json | null
          site_logistics_notes: string | null
          start_date: string
          status: string
          updated_at: string
          vendor_job_number: string | null
          venue_id: string | null
        }
        ComputedFields: never
        Insert: {
          budget?: number | null
          category?: string | null
          contract_id?: string | null
          created_at?: string
          customer_id?: string | null
          dispatch_notes?: string | null
          emp_job_number?: string | null
          employer_id?: string | null
          end_date: string
          event_id_p1?: string | null
          event_id_p2?: string | null
          event_series?: string | null
          id?: string
          job_number?: string | null
          legacy_access_id?: number | null
          master_contract_id?: string | null
          notes?: string | null
          onsite_contact_name?: string | null
          onsite_contact_phone?: string | null
          owner_steward_id?: string | null
          pay_end_1?: string | null
          pay_end_2?: string | null
          pay_start_1?: string | null
          pay_start_2?: string | null
          payroll_company_id?: string | null
          payroll_periods?: Json | null
          pdf_file_name?: string | null
          pdf_storage_path?: string | null
          pipeline_stage?: string
          po_number?: number | null
          ppe_gear_notes?: string | null
          priority?: string | null
          project_name: string
          project_type_id?: number | null
          rate_sheet_id?: string | null
          report_col_labels?: Json | null
          start_date: string
          status?: string
          updated_at?: string
          vendor_job_number?: string | null
          venue_id?: string | null
        }
        Update: {
          budget?: number | null
          category?: string | null
          contract_id?: string | null
          created_at?: string
          customer_id?: string | null
          dispatch_notes?: string | null
          emp_job_number?: string | null
          employer_id?: string | null
          end_date?: string
          event_id_p1?: string | null
          event_id_p2?: string | null
          event_series?: string | null
          id?: string
          job_number?: string | null
          legacy_access_id?: number | null
          master_contract_id?: string | null
          notes?: string | null
          onsite_contact_name?: string | null
          onsite_contact_phone?: string | null
          owner_steward_id?: string | null
          pay_end_1?: string | null
          pay_end_2?: string | null
          pay_start_1?: string | null
          pay_start_2?: string | null
          payroll_company_id?: string | null
          payroll_periods?: Json | null
          pdf_file_name?: string | null
          pdf_storage_path?: string | null
          pipeline_stage?: string
          po_number?: number | null
          ppe_gear_notes?: string | null
          priority?: string | null
          project_name?: string
          project_type_id?: number | null
          rate_sheet_id?: string | null
          report_col_labels?: Json | null
          site_logistics_notes?: string | null
          start_date?: string
          status?: string
          updated_at?: string
          vendor_job_number?: string | null
          venue_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shows_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shows_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shows_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_client_credit_standing"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "shows_employer_id_fkey"
            columns: ["employer_id"]
            isOneToOne: false
            referencedRelation: "employers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shows_owner_steward_id_fkey"
            columns: ["owner_steward_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shows_owner_steward_id_fkey"
            columns: ["owner_steward_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "shows_owner_steward_id_fkey"
            columns: ["owner_steward_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "shows_owner_steward_id_fkey"
            columns: ["owner_steward_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shows_owner_steward_id_fkey"
            columns: ["owner_steward_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shows_owner_steward_id_fkey"
            columns: ["owner_steward_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shows_owner_steward_id_fkey"
            columns: ["owner_steward_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shows_payroll_company_id_fkey"
            columns: ["payroll_company_id"]
            isOneToOne: false
            referencedRelation: "employers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shows_project_type_id_fkey"
            columns: ["project_type_id"]
            isOneToOne: false
            referencedRelation: "project_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shows_rate_sheet_id_fkey"
            columns: ["rate_sheet_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shows_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      skill_aliases: {
        Row: {
          alias_normalized: string
          alias_text: string
          canonical_skill_name: string
          created_at: string
          id: string
          position_id: number | null
          skill_id: number | null
        }
        ComputedFields: never
        Insert: {
          alias_normalized: string
          alias_text: string
          canonical_skill_name: string
          created_at?: string
          id?: string
          position_id?: number | null
          skill_id?: number | null
        }
        Update: {
          alias_normalized?: string
          alias_text?: string
          canonical_skill_name?: string
          created_at?: string
          id?: string
          position_id?: number | null
          skill_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "skill_aliases_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "skill_aliases_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      skills: {
        Row: {
          active: boolean
          id: number
          level_number: number | null
          requires_cert_expiry: boolean
          skill_code: string
          skill_name: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          id?: number
          level_number?: number | null
          requires_cert_expiry?: boolean
          skill_code: string
          skill_name: string
        }
        Update: {
          active?: boolean
          id?: number
          level_number?: number | null
          requires_cert_expiry?: boolean
          skill_code?: string
          skill_name?: string
        }
        Relationships: []
      }
      steward_shift_splits: {
        Row: {
          base_rate: number
          created_at: string
          date_worked: string
          dt_hours: number
          employee_id: string | null
          end_time: string | null
          entry_id: string | null
          id: string
          meals: number | null
          ot_hours: number
          position_id: number | null
          row_key: string
          show_id: string
          split_index: number
          st_hours: number
          start_time: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          base_rate?: number
          created_at?: string
          date_worked: string
          dt_hours?: number
          employee_id?: string | null
          end_time?: string | null
          entry_id?: string | null
          id?: string
          meals?: number | null
          ot_hours?: number
          position_id?: number | null
          row_key: string
          show_id: string
          split_index?: number
          st_hours?: number
          start_time?: string | null
          updated_at?: string
        }
        Update: {
          base_rate?: number
          created_at?: string
          date_worked?: string
          dt_hours?: number
          employee_id?: string | null
          end_time?: string | null
          entry_id?: string | null
          id?: string
          meals?: number | null
          ot_hours?: number
          position_id?: number | null
          row_key?: string
          show_id?: string
          split_index?: number
          st_hours?: number
          start_time?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "steward_shift_splits_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "steward_shift_splits_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "steward_time_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "steward_shift_splits_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "steward_shift_splits_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
        ]
      }
      steward_time_entries: {
        Row: {
          archived_position_title: string | null
          attendance_status: string | null
          base_rate: number
          created_at: string | null
          date_worked: string
          dt_hours: number
          employee_id: string | null
          end_time: string | null
          hdr_hours: number
          id: string
          late_minutes: number | null
          level_number: number
          meals: number | null
          mp_hours: number
          notes: string | null
          num_ext_shows: number | null
          num_show_calls: number
          ot_hours: number
          position_id: number | null
          reconciled: boolean
          show_call_rate: number
          show_id: string | null
          sp_sho1_hours: number | null
          sp_sho1_rate: number | null
          sp_sho2_hours: number | null
          sp_sho2_rate: number | null
          special_rate: number
          special_rate_hours: number
          special_rate2: number | null
          special_rate2_hours: number | null
          st_hours: number
          start_time: string | null
          ta_rate_spec: number
          ta_rate1: number
          ta_rate1_hours: number
        }
        ComputedFields: never
        Insert: {
          archived_position_title?: string | null
          attendance_status?: string | null
          base_rate?: number
          created_at?: string | null
          date_worked: string
          dt_hours?: number
          employee_id?: string | null
          end_time?: string | null
          hdr_hours?: number
          id?: string
          late_minutes?: number | null
          level_number?: number
          meals?: number | null
          mp_hours?: number
          notes?: string | null
          num_ext_shows?: number | null
          num_show_calls?: number
          ot_hours?: number
          position_id?: number | null
          reconciled?: boolean
          show_call_rate?: number
          show_id?: string | null
          sp_sho1_hours?: number | null
          sp_sho1_rate?: number | null
          sp_sho2_hours?: number | null
          sp_sho2_rate?: number | null
          special_rate?: number
          special_rate_hours?: number
          special_rate2?: number | null
          special_rate2_hours?: number | null
          st_hours?: number
          start_time?: string | null
          ta_rate_spec?: number
          ta_rate1?: number
          ta_rate1_hours?: number
        }
        Update: {
          archived_position_title?: string | null
          attendance_status?: string | null
          base_rate?: number
          created_at?: string | null
          date_worked?: string
          dt_hours?: number
          employee_id?: string | null
          end_time?: string | null
          hdr_hours?: number
          id?: string
          late_minutes?: number | null
          level_number?: number
          meals?: number | null
          mp_hours?: number
          notes?: string | null
          num_ext_shows?: number | null
          num_show_calls?: number
          ot_hours?: number
          position_id?: number | null
          reconciled?: boolean
          show_call_rate?: number
          show_id?: string | null
          sp_sho1_hours?: number | null
          sp_sho1_rate?: number | null
          sp_sho2_hours?: number | null
          sp_sho2_rate?: number | null
          special_rate?: number
          special_rate_hours?: number
          special_rate2?: number | null
          special_rate2_hours?: number | null
          st_hours?: number
          start_time?: string | null
          ta_rate_spec?: number
          ta_rate1?: number
          ta_rate1_hours?: number
        }
        Relationships: [
          {
            foreignKeyName: "steward_time_entries_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "steward_time_entries_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "steward_time_entries_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "steward_time_entries_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "steward_time_entries_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "steward_time_entries_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "steward_time_entries_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "steward_time_entries_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "steward_time_entries_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "steward_time_entries_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "steward_time_entries_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_dispatch_kpis"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "steward_time_entries_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_budget_burn_and_penalties"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "steward_time_entries_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_financial_summary"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "steward_time_entries_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_training_hours_report"
            referencedColumns: ["show_id"]
          },
        ]
      }
      stewards_reports: {
        Row: {
          comments: string | null
          company_rep: string | null
          created_at: string
          dock_sitters: string | null
          dock_sitters_hired: string | null
          helpful_worker: string | null
          id: string
          injuries: string | null
          job_site_issues: string | null
          legacy_access_id: number | null
          load_in_times: string | null
          load_out_times: string | null
          no_shows: string | null
          notes: string | null
          num_crew_in_out: number | null
          number_of_show_crew: number | null
          number_of_show_days: string | null
          onsite_lead_for_production: string | null
          prod_stage_manager: string | null
          run_crew: string | null
          show_id: string
          sr_email: string | null
          sr_phone: string | null
          tardies: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          comments?: string | null
          company_rep?: string | null
          created_at?: string
          dock_sitters?: string | null
          dock_sitters_hired?: string | null
          helpful_worker?: string | null
          id?: string
          injuries?: string | null
          job_site_issues?: string | null
          legacy_access_id?: number | null
          load_in_times?: string | null
          load_out_times?: string | null
          no_shows?: string | null
          notes?: string | null
          num_crew_in_out?: number | null
          number_of_show_crew?: number | null
          number_of_show_days?: string | null
          onsite_lead_for_production?: string | null
          prod_stage_manager?: string | null
          run_crew?: string | null
          show_id: string
          sr_email?: string | null
          sr_phone?: string | null
          tardies?: string | null
          updated_at?: string
        }
        Update: {
          comments?: string | null
          company_rep?: string | null
          created_at?: string
          dock_sitters?: string | null
          dock_sitters_hired?: string | null
          helpful_worker?: string | null
          id?: string
          injuries?: string | null
          job_site_issues?: string | null
          legacy_access_id?: number | null
          load_in_times?: string | null
          load_out_times?: string | null
          no_shows?: string | null
          notes?: string | null
          num_crew_in_out?: number | null
          number_of_show_crew?: number | null
          number_of_show_days?: string | null
          onsite_lead_for_production?: string | null
          prod_stage_manager?: string | null
          run_crew?: string | null
          show_id?: string
          sr_email?: string | null
          sr_phone?: string | null
          tardies?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stewards_reports_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: true
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stewards_reports_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: true
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "stewards_reports_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: true
            referencedRelation: "v_dispatch_kpis"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "stewards_reports_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: true
            referencedRelation: "v_show_budget_burn_and_penalties"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "stewards_reports_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: true
            referencedRelation: "v_show_financial_summary"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "stewards_reports_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: true
            referencedRelation: "v_training_hours_report"
            referencedColumns: ["show_id"]
          },
        ]
      }
      timecard_work_code_splits: {
        Row: {
          dt_hours: number
          hdt_hours: number
          id: string
          notes: string | null
          ot_hours: number
          rate_override: number | null
          st_hours: number
          timecard_id: string
          work_code: string
        }
        ComputedFields: never
        Insert: {
          dt_hours?: number
          hdt_hours?: number
          id?: string
          notes?: string | null
          ot_hours?: number
          rate_override?: number | null
          st_hours?: number
          timecard_id: string
          work_code: string
        }
        Update: {
          dt_hours?: number
          hdt_hours?: number
          id?: string
          notes?: string | null
          ot_hours?: number
          rate_override?: number | null
          st_hours?: number
          timecard_id?: string
          work_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "timecard_work_code_splits_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: false
            referencedRelation: "shift_timecards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timecard_work_code_splits_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["timecard_id"]
          },
          {
            foreignKeyName: "timecard_work_code_splits_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: false
            referencedRelation: "v_active_shift_compliance"
            referencedColumns: ["timecard_id"]
          },
          {
            foreignKeyName: "timecard_work_code_splits_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: false
            referencedRelation: "v_client_billing_calc"
            referencedColumns: ["timecard_id"]
          },
          {
            foreignKeyName: "timecard_work_code_splits_timecard_id_fkey"
            columns: ["timecard_id"]
            isOneToOne: false
            referencedRelation: "v_shift_payroll_calc"
            referencedColumns: ["timecard_id"]
          },
        ]
      }
      training_courses: {
        Row: {
          certification_valid_months: number | null
          course_code: string
          created_at: string
          default_duration_hours: number
          default_stipend_amount: number | null
          description: string | null
          grants_certification: boolean
          id: string
          is_active: boolean
          is_paid_training: boolean
          linked_skill_id: number | null
          required_for_venue_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          certification_valid_months?: number | null
          course_code: string
          created_at?: string
          default_duration_hours?: number
          default_stipend_amount?: number | null
          description?: string | null
          grants_certification?: boolean
          id?: string
          is_active?: boolean
          is_paid_training?: boolean
          linked_skill_id?: number | null
          required_for_venue_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          certification_valid_months?: number | null
          course_code?: string
          created_at?: string
          default_duration_hours?: number
          default_stipend_amount?: number | null
          description?: string | null
          grants_certification?: boolean
          id?: string
          is_active?: boolean
          is_paid_training?: boolean
          linked_skill_id?: number | null
          required_for_venue_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "training_courses_linked_skill_id_fkey"
            columns: ["linked_skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_courses_required_for_venue_id_fkey"
            columns: ["required_for_venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      training_enrollments: {
        Row: {
          attendance_status: string
          cert_expires_on: string | null
          cert_issued_date: string | null
          certificate_number: string | null
          checked_in_at: string | null
          checked_out_at: string | null
          created_at: string
          crew_id: string
          enrollment_source: string
          hours_credited: number | null
          id: string
          notes: string | null
          offer_expires_at: string | null
          offer_sent_at: string | null
          offer_status: string
          passed: boolean | null
          responded_at: string | null
          score: number | null
          session_id: string
          updated_at: string
          verified_by: string | null
          waitlist_position: number | null
        }
        ComputedFields: never
        Insert: {
          attendance_status?: string
          cert_expires_on?: string | null
          cert_issued_date?: string | null
          certificate_number?: string | null
          checked_in_at?: string | null
          checked_out_at?: string | null
          created_at?: string
          crew_id: string
          enrollment_source?: string
          hours_credited?: number | null
          id?: string
          notes?: string | null
          offer_expires_at?: string | null
          offer_sent_at?: string | null
          offer_status?: string
          passed?: boolean | null
          responded_at?: string | null
          score?: number | null
          session_id: string
          updated_at?: string
          verified_by?: string | null
          waitlist_position?: number | null
        }
        Update: {
          attendance_status?: string
          cert_expires_on?: string | null
          cert_issued_date?: string | null
          certificate_number?: string | null
          checked_in_at?: string | null
          checked_out_at?: string | null
          created_at?: string
          crew_id?: string
          enrollment_source?: string
          hours_credited?: number | null
          id?: string
          notes?: string | null
          offer_expires_at?: string | null
          offer_sent_at?: string | null
          offer_status?: string
          passed?: boolean | null
          responded_at?: string | null
          score?: number | null
          session_id?: string
          updated_at?: string
          verified_by?: string | null
          waitlist_position?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "training_enrollments_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_enrollments_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "training_enrollments_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "training_enrollments_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "training_enrollments_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "training_enrollments_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "training_enrollments_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "training_enrollments_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "training_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_enrollments_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "v_training_session_summary"
            referencedColumns: ["session_id"]
          },
          {
            foreignKeyName: "training_enrollments_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_enrollments_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "training_enrollments_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "training_enrollments_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "training_enrollments_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "training_enrollments_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "training_enrollments_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
        ]
      }
      training_sessions: {
        Row: {
          course_id: string
          created_at: string
          created_by: string | null
          end_time: string
          external_instructor_name: string | null
          id: string
          instructor_crew_id: string | null
          max_capacity: number
          notes: string | null
          offer_deadline: string | null
          room_location: string | null
          session_date: string
          start_time: string
          status: string
          updated_at: string
          venue_id: string | null
        }
        ComputedFields: never
        Insert: {
          course_id: string
          created_at?: string
          created_by?: string | null
          end_time: string
          external_instructor_name?: string | null
          id?: string
          instructor_crew_id?: string | null
          max_capacity?: number
          notes?: string | null
          offer_deadline?: string | null
          room_location?: string | null
          session_date: string
          start_time: string
          status?: string
          updated_at?: string
          venue_id?: string | null
        }
        Update: {
          course_id?: string
          created_at?: string
          created_by?: string | null
          end_time?: string
          external_instructor_name?: string | null
          id?: string
          instructor_crew_id?: string | null
          max_capacity?: number
          notes?: string | null
          offer_deadline?: string | null
          room_location?: string | null
          session_date?: string
          start_time?: string
          status?: string
          updated_at?: string
          venue_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "training_sessions_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "training_courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_sessions_instructor_crew_id_fkey"
            columns: ["instructor_crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_sessions_instructor_crew_id_fkey"
            columns: ["instructor_crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "training_sessions_instructor_crew_id_fkey"
            columns: ["instructor_crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "training_sessions_instructor_crew_id_fkey"
            columns: ["instructor_crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "training_sessions_instructor_crew_id_fkey"
            columns: ["instructor_crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "training_sessions_instructor_crew_id_fkey"
            columns: ["instructor_crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "training_sessions_instructor_crew_id_fkey"
            columns: ["instructor_crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "training_sessions_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      tsj_badges: {
        Row: {
          card_id: number | null
          crew_id: string | null
          first_name: string | null
          id: number
          last_name: string | null
          legacy_access_id: number | null
          legacy_employee_id: number | null
          middle_initial: string | null
        }
        ComputedFields: never
        Insert: {
          card_id?: number | null
          crew_id?: string | null
          first_name?: string | null
          id?: number
          last_name?: string | null
          legacy_access_id?: number | null
          legacy_employee_id?: number | null
          middle_initial?: string | null
        }
        Update: {
          card_id?: number | null
          crew_id?: string | null
          first_name?: string | null
          id?: number
          last_name?: string | null
          legacy_access_id?: number | null
          legacy_employee_id?: number | null
          middle_initial?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tsj_badges_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tsj_badges_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "tsj_badges_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "tsj_badges_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "tsj_badges_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "tsj_badges_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "tsj_badges_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
        ]
      }
      ui_color_swatches: {
        Row: {
          hex_code: string
          sort_order: number
          swatch_name: string
          text_contrast_hex: string
        }
        ComputedFields: never
        Insert: {
          hex_code: string
          sort_order?: number
          swatch_name: string
          text_contrast_hex?: string
        }
        Update: {
          hex_code?: string
          sort_order?: number
          swatch_name?: string
          text_contrast_hex?: string
        }
        Relationships: []
      }
      union_grievances: {
        Row: {
          affected_crew_id: string | null
          claimed_amount: number
          contract_id: string | null
          created_at: string
          customer_id: string | null
          employer_id: string | null
          filed_by_id: string | null
          grievance_number: string
          grievance_type: string
          id: string
          incident_date: string
          resolution_notes: string | null
          resolved_at: string | null
          settled_amount: number | null
          show_id: string | null
          stage: string
          summary: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          affected_crew_id?: string | null
          claimed_amount?: number
          contract_id?: string | null
          created_at?: string
          customer_id?: string | null
          employer_id?: string | null
          filed_by_id?: string | null
          grievance_number: string
          grievance_type?: string
          id?: string
          incident_date?: string
          resolution_notes?: string | null
          resolved_at?: string | null
          settled_amount?: number | null
          show_id?: string | null
          stage?: string
          summary: string
          updated_at?: string
        }
        Update: {
          affected_crew_id?: string | null
          claimed_amount?: number
          contract_id?: string | null
          created_at?: string
          customer_id?: string | null
          employer_id?: string | null
          filed_by_id?: string | null
          grievance_number?: string
          grievance_type?: string
          id?: string
          incident_date?: string
          resolution_notes?: string | null
          resolved_at?: string | null
          settled_amount?: number | null
          show_id?: string | null
          stage?: string
          summary?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "union_grievances_affected_crew_id_fkey"
            columns: ["affected_crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "union_grievances_affected_crew_id_fkey"
            columns: ["affected_crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "union_grievances_affected_crew_id_fkey"
            columns: ["affected_crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "union_grievances_affected_crew_id_fkey"
            columns: ["affected_crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "union_grievances_affected_crew_id_fkey"
            columns: ["affected_crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "union_grievances_affected_crew_id_fkey"
            columns: ["affected_crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "union_grievances_affected_crew_id_fkey"
            columns: ["affected_crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "union_grievances_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "union_grievances_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "union_grievances_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_client_credit_standing"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "union_grievances_employer_id_fkey"
            columns: ["employer_id"]
            isOneToOne: false
            referencedRelation: "employers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "union_grievances_filed_by_id_fkey"
            columns: ["filed_by_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "union_grievances_filed_by_id_fkey"
            columns: ["filed_by_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "union_grievances_filed_by_id_fkey"
            columns: ["filed_by_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "union_grievances_filed_by_id_fkey"
            columns: ["filed_by_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "union_grievances_filed_by_id_fkey"
            columns: ["filed_by_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "union_grievances_filed_by_id_fkey"
            columns: ["filed_by_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "union_grievances_filed_by_id_fkey"
            columns: ["filed_by_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "union_grievances_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "union_grievances_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "union_grievances_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_dispatch_kpis"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "union_grievances_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_budget_burn_and_penalties"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "union_grievances_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_financial_summary"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "union_grievances_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_training_hours_report"
            referencedColumns: ["show_id"]
          },
        ]
      }
      vendors: {
        Row: {
          cell_phone: string | null
          company: string
          created_at: string
          email: string | null
          first_name: string | null
          id: string
          last_name: string | null
          legacy_access_id: number | null
          phone: string | null
        }
        ComputedFields: never
        Insert: {
          cell_phone?: string | null
          company: string
          created_at?: string
          email?: string | null
          first_name?: string | null
          id?: string
          last_name?: string | null
          legacy_access_id?: number | null
          phone?: string | null
        }
        Update: {
          cell_phone?: string | null
          company?: string
          created_at?: string
          email?: string | null
          first_name?: string | null
          id?: string
          last_name?: string | null
          legacy_access_id?: number | null
          phone?: string | null
        }
        Relationships: []
      }
      venue_checkin_zones: {
        Row: {
          access_notes: string | null
          created_at: string
          id: string
          is_active: boolean
          latitude: number | null
          longitude: number | null
          radius_meters: number
          venue_id: string
          zone_code: string
          zone_name: string
          zone_type: string
        }
        ComputedFields: never
        Insert: {
          access_notes?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          latitude?: number | null
          longitude?: number | null
          radius_meters?: number
          venue_id: string
          zone_code: string
          zone_name: string
          zone_type?: string
        }
        Update: {
          access_notes?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          latitude?: number | null
          longitude?: number | null
          radius_meters?: number
          venue_id?: string
          zone_code?: string
          zone_name?: string
          zone_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "venue_checkin_zones_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      venue_contacts: {
        Row: {
          contact_id: string
          is_primary: boolean | null
          role_label: string | null
          venue_id: string
        }
        ComputedFields: never
        Insert: {
          contact_id: string
          is_primary?: boolean | null
          role_label?: string | null
          venue_id: string
        }
        Update: {
          contact_id?: string
          is_primary?: boolean | null
          role_label?: string | null
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "venue_contacts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venue_contacts_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      venues: {
        Row: {
          address: string | null
          calendar_color: string | null
          checkin_gate_notes: string | null
          created_at: string
          default_employer_id: string | null
          dock_instructions: string | null
          geofence_radius_meters: number
          id: string
          jurisdiction_code: string | null
          latitude: number | null
          legacy_access_id: number | null
          longitude: number | null
          map_notes: string | null
          map_url: string | null
          parking_instructions: string | null
          phone: string | null
          updated_at: string
          venue_name: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          calendar_color?: string | null
          checkin_gate_notes?: string | null
          created_at?: string
          default_employer_id?: string | null
          dock_instructions?: string | null
          geofence_radius_meters?: number
          id?: string
          jurisdiction_code?: string | null
          latitude?: number | null
          legacy_access_id?: number | null
          longitude?: number | null
          map_notes?: string | null
          map_url?: string | null
          parking_instructions?: string | null
          phone?: string | null
          updated_at?: string
          venue_name: string
        }
        Update: {
          address?: string | null
          calendar_color?: string | null
          checkin_gate_notes?: string | null
          created_at?: string
          default_employer_id?: string | null
          dock_instructions?: string | null
          geofence_radius_meters?: number
          id?: string
          jurisdiction_code?: string | null
          latitude?: number | null
          legacy_access_id?: number | null
          longitude?: number | null
          map_notes?: string | null
          map_url?: string | null
          parking_instructions?: string | null
          phone?: string | null
          updated_at?: string
          venue_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "venues_default_employer_id_fkey"
            columns: ["default_employer_id"]
            isOneToOne: false
            referencedRelation: "employers"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      overhire_call_rankings: {
        Row: {
          call_rank: number | null
          cycle_label: string | null
          cycle_start_year: number | null
          distinct_days_worked: number | null
          employee_id: string | null
          first_name: string | null
          full_name: string | null
          last_call_date: string | null
          last_name: string | null
          sen_number: number | null
          total_calls_taken: number | null
          total_hours: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      tech_shift_counts_by_cycle: {
        Row: {
          calls_taken: number | null
          cycle_end_date: string | null
          cycle_label: string | null
          cycle_start_date: string | null
          cycle_start_year: number | null
          distinct_days_worked: number | null
          employee_id: string | null
          first_name: string | null
          full_name: string | null
          is_overhire: boolean | null
          last_call_date: string | null
          last_name: string | null
          sen_number: number | null
          total_hours: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_6th_7th_day_tracker: {
        Row: {
          crew_id: string | null
          day_number_in_week: number | null
          full_name: string | null
          is_6th_or_7th_day: boolean | null
          payroll_week_start: string | null
          sen_number: number | null
          work_date: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
        ]
      }
      v_abi_mastermind_export: {
        Row: {
          abi_company_code: string | null
          actual_in: string | null
          actual_out: string | null
          auto_allowance_tot: number | null
          base_pay_rate: number | null
          c_subtotal: number | null
          cancel_min_hours: number | null
          crew_id: string | null
          dt_hours: number | null
          dues_amount: number | null
          employer_id: string | null
          employer_name: string | null
          event_id_p1: string | null
          event_id_p2: string | null
          first_name: string | null
          flex_amount: number | null
          gross_pay_amount: number | null
          hdt_hours: number | null
          job_number: string | null
          kronos_id: string | null
          last_name: string | null
          last4_ssn: string | null
          ledger_id: string | null
          meals: number | null
          mp_hours: number | null
          ot_hours: number | null
          payout_status: string | null
          payroll_export_format: string | null
          per_diem_and_lodging_tot: number | null
          position_code: string | null
          position_title: string | null
          project_name: string | null
          ret_401k_amount: number | null
          show_id: string | null
          st_hours: number | null
          timecard_id: string | null
          training_fund_amount: number | null
          tsj_id: number | null
          vac_tot: number | null
          vendor_job_number: string | null
          work_code: string | null
          work_date: string | null
          zero_padded_tsj_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_active_shift_compliance: {
        Row: {
          actual_in: string | null
          compliance_alert: string | null
          continuous_hours_since_meal: number | null
          crew_id: string | null
          full_name: string | null
          meal_end: string | null
          meal_start: string | null
          meal_trigger_hours: number | null
          position_title: string | null
          project_name: string | null
          show_id: string | null
          timecard_id: string | null
          work_date: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_dispatch_kpis"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_budget_burn_and_penalties"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_financial_summary"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_training_hours_report"
            referencedColumns: ["show_id"]
          },
        ]
      }
      v_billing_by_work_code: {
        Row: {
          auto_tot: number | null
          billable_hours: number | null
          c_subtotal: number | null
          crew_id: string | null
          dt_hours: number | null
          employee_name: string | null
          gross_pay: number | null
          hdt_hours: number | null
          job_number: string | null
          ot_hours: number | null
          position_title: string | null
          project_name: string | null
          show_id: string | null
          st_hours: number | null
          total_client_bill: number | null
          work_code: string | null
          work_date: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_dispatch_kpis"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_budget_burn_and_penalties"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_financial_summary"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_training_hours_report"
            referencedColumns: ["show_id"]
          },
        ]
      }
      v_cert_expiration_radar: {
        Row: {
          cert_expires_on: string | null
          crew_id: string | null
          days_until_expiry: number | null
          email: string | null
          expiry_status: string | null
          full_name: string | null
          phone: string | null
          roster_classification: string | null
          sen_number: number | null
          skill_code: string | null
          skill_id: number | null
          skill_name: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "employee_skills_employee_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_skills_employee_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_skills_employee_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "employee_skills_employee_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "employee_skills_employee_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "employee_skills_employee_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "employee_skills_employee_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "employee_skills_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      v_client_billing_calc: {
        Row: {
          auto_bill_amount: number | null
          cancel_min_hours: number | null
          crew_id: string | null
          customer_company: string | null
          customer_id: string | null
          dt_hours: number | null
          employee_name: string | null
          hdt_hours: number | null
          job_number: string | null
          labor_bill_amount: number | null
          ot_hours: number | null
          position_code: string | null
          position_id: number | null
          position_title: string | null
          project_name: string | null
          resolved_bill_rate: number | null
          resolved_billable_hours: number | null
          show_id: string | null
          st_hours: number | null
          timecard_id: string | null
          total_client_bill: number | null
          total_employer_cost: number | null
          work_code: string | null
          work_date: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_dispatch_kpis"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_budget_burn_and_penalties"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_financial_summary"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_training_hours_report"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "shows_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shows_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_client_credit_standing"
            referencedColumns: ["customer_id"]
          },
        ]
      }
      v_client_credit_standing: {
        Row: {
          company: string | null
          credit_limit: number | null
          credit_status: string | null
          customer_id: string | null
          exceeds_credit_limit: boolean | null
          factoring_eligible: boolean | null
          open_ar_balance: number | null
          overdue_ar_balance: number | null
          payment_terms_days: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_crew_call_sheet: {
        Row: {
          assignment_status: string | null
          call_block_id: string | null
          call_end: string | null
          call_id: string | null
          call_instructions: string | null
          call_phase: string | null
          call_sheet_acknowledged: boolean | null
          call_start: string | null
          checkin_gate_notes: string | null
          contract_name: string | null
          crew_id: string | null
          crew_name: string | null
          department: string | null
          dress_code: string | null
          employer_color: string | null
          eta_minutes: number | null
          explicit_end_display: string | null
          explicit_start_display: string | null
          job_number: string | null
          jurisdiction_code: string | null
          linked_block_title: string | null
          offer_type: string | null
          onsite_steward_name: string | null
          onsite_steward_phone: string | null
          onsite_steward_photo_url: string | null
          parking_instructions: string | null
          payroll_employer_name: string | null
          payroll_onboarding_notes: string | null
          payroll_portal_name: string | null
          payroll_portal_url: string | null
          position_code: string | null
          position_title: string | null
          project_name: string | null
          required_tools: string | null
          show_id: string | null
          skill_display_priority: number | null
          venue_address: string | null
          venue_color: string | null
          venue_name: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "call_assignments_employee_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_assignments_employee_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "call_assignments_employee_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "call_assignments_employee_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_assignments_employee_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_assignments_employee_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "call_assignments_employee_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "labor_calls_call_block_id_fkey"
            columns: ["call_block_id"]
            isOneToOne: false
            referencedRelation: "call_blocks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "labor_calls_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "labor_calls_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "labor_calls_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_dispatch_kpis"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "labor_calls_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_budget_burn_and_penalties"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "labor_calls_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_financial_summary"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "labor_calls_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_training_hours_report"
            referencedColumns: ["show_id"]
          },
        ]
      }
      v_dispatch_kpis: {
        Row: {
          confirmed_slots: number | null
          day_off_responses: number | null
          end_date: string | null
          fill_rate_pct: number | null
          passed_responses: number | null
          pending_offers: number | null
          project_name: string | null
          show_id: string | null
          show_status: string | null
          start_date: string | null
          total_calls: number | null
          total_slots_needed: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_employer_contribution_worksheet: {
        Row: {
          crew_id: string | null
          customer_company: string | null
          dues_rate: number | null
          first_name: string | null
          flex_plan_rate: number | null
          gt_summed: number | null
          job_number: string | null
          last_name: string | null
          last4_ssn: string | null
          payroll_company: string | null
          project_name: string | null
          ret_plan_rate: number | null
          sen_number: number | null
          show_begin: string | null
          show_end: string | null
          show_id: string | null
          sorted_name: string | null
          steward_owner: string | null
          sum_401k: number | null
          sum_auto_tot: number | null
          sum_c_subtotal: number | null
          sum_dt_hours: number | null
          sum_dues: number | null
          sum_flex: number | null
          sum_gross_pay: number | null
          sum_hdt_hours: number | null
          sum_ot_hours: number | null
          sum_per_diem_lodging: number | null
          sum_st_hours: number | null
          sum_training_fund: number | null
          sum_vac_tot: number | null
          training_fund_rate: number | null
          vac_plan_rate: number | null
          vendor_job_number: string | null
          venue_name: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_dispatch_kpis"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_budget_burn_and_penalties"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_financial_summary"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_training_hours_report"
            referencedColumns: ["show_id"]
          },
        ]
      }
      v_member_dues_standing: {
        Row: {
          crew_id: string | null
          dues_paid_through: string | null
          dues_standing: string | null
          full_name: string | null
          home_local_code: string | null
          roster_classification: string | null
          unpaid_dues_balance: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_shift_payroll_calc: {
        Row: {
          actual_in: string | null
          actual_out: string | null
          auto_rate: number | null
          auto_rate_id: string | null
          auto_tot: number | null
          auto_unit: string | null
          auto_units: number | null
          billable_hours: number | null
          c_rate: number | null
          c_subtotal: number | null
          cancel_min_hours: number | null
          cancel_min_tot: number | null
          contract_id: string | null
          contract_name: string | null
          crew_id: string | null
          dt_hours: number | null
          dt_rate: number | null
          dt_tot: number | null
          dues_amount: number | null
          dues_rate: number | null
          employer_id: string | null
          event_id_p1: string | null
          event_id_p2: string | null
          ext_show_tot: number | null
          flex_amount: number | null
          flex_plan_rate: number | null
          gross_pay: number | null
          hdt_hours: number | null
          hdt_rate: number | null
          hdt_tot: number | null
          hold_reason: string | null
          hrs_subtotal: number | null
          is_on_hold: boolean | null
          job_number: string | null
          level_number: number | null
          lodging_reimbursement: number | null
          meals: number | null
          mp_hours: number | null
          mp_tot: number | null
          num_ext_shows: number | null
          num_show_calls: number | null
          ot_hours: number | null
          ot_rate: number | null
          ot_tot: number | null
          per_diem_amount: number | null
          per_diem_and_lodging_tot: number | null
          position_id: number | null
          project_name: string | null
          rec_prem_hours: number | null
          rec_spec_rate: number | null
          rec_tot: number | null
          ret_401k_amount: number | null
          ret_plan_rate: number | null
          sh_call_subtotal: number | null
          show_call_rate: number | null
          show_call_spec_amount: number | null
          show_id: string | null
          spec_r_tot: number | null
          special_rate: number | null
          special_rate_hours: number | null
          st_hours: number | null
          st_tot: number | null
          ta_rate1: number | null
          ta_rate1_hours: number | null
          ta_spec_amount: number | null
          ta_subtotal: number | null
          timecard_id: string | null
          timecard_status: string | null
          total_pay_with_auto: number | null
          training_fund_amount: number | null
          training_fund_rate: number | null
          vac_plan_rate: number | null
          vac_tot: number | null
          vendor_job_number: string | null
          work_code: string | null
          work_date: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "shift_timecards_auto_rate_id_fkey"
            columns: ["auto_rate_id"]
            isOneToOne: false
            referencedRelation: "contract_rates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_dispatch_kpis"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_budget_burn_and_penalties"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_show_financial_summary"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "shift_timecards_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "v_training_hours_report"
            referencedColumns: ["show_id"]
          },
          {
            foreignKeyName: "shows_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      v_show_budget_burn_and_penalties: {
        Row: {
          budget: number | null
          budget_burn_pct: number | null
          current_total_cost: number | null
          estimated_client_bill: number | null
          estimated_margin: number | null
          job_number: string | null
          project_name: string | null
          show_id: string | null
          total_cancel_min_dollars: number | null
          total_cancel_min_hours: number | null
          total_meal_penalty_dollars: number | null
          total_meal_penalty_hours: number | null
          total_turnaround_dollars: number | null
          total_turnaround_hours: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_show_financial_summary: {
        Row: {
          budget: number | null
          customer_id: string | null
          end_date: string | null
          estimated_client_bill: number | null
          estimated_margin: number | null
          job_number: string | null
          project_name: string | null
          show_id: string | null
          start_date: string | null
          status: string | null
          total_auto_allowances: number | null
          total_cost: number | null
          total_employer_fringes: number | null
          total_expenses: number | null
          total_payments: number | null
          total_per_diem_lodging: number | null
          total_w2_gross: number | null
          total_worked_hours: number | null
          unique_crew_count: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "shows_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shows_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_client_credit_standing"
            referencedColumns: ["customer_id"]
          },
        ]
      }
      v_tech_conduct_summary: {
        Row: {
          active_restriction_count: number | null
          crew_id: string | null
          cycle_offense_points: number | null
          dismissals: number | null
          dock_sittings: number | null
          dues_standing: string | null
          full_name: string | null
          is_globally_suspended: boolean | null
          is_overhire: boolean | null
          last_incident_date: string | null
          late_call_outs: number | null
          no_call_no_shows: number | null
          remaining_skip_penalty_calls: number | null
          roster_classification: string | null
          sen_number: number | null
          tardies: number | null
          timely_call_outs: number | null
          unable_to_contacts: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_tech_training_transcript: {
        Row: {
          attendance_status: string | null
          cert_expires_on: string | null
          cert_issued_date: string | null
          certificate_number: string | null
          course_code: string | null
          course_title: string | null
          crew_id: string | null
          cycle_label: string | null
          cycle_start_year: number | null
          full_name: string | null
          hours_credited: number | null
          linked_skill_name: string | null
          offer_status: string | null
          passed: boolean | null
          sen_number: number | null
          session_date: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_training_hours_report: {
        Row: {
          crew_id: string | null
          dt_hours: number | null
          end_date: string | null
          full_name: string | null
          job_notes: string | null
          ot_hours: number | null
          sen_number: number | null
          show_id: string | null
          st_hours: number | null
          start_date: string | null
          training_name: string | null
          work_date: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "overhire_call_rankings"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "tech_shift_counts_by_cycle"
            referencedColumns: ["employee_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_abi_mastermind_export"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_member_dues_standing"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_conduct_summary"
            referencedColumns: ["crew_id"]
          },
          {
            foreignKeyName: "shift_timecards_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "v_tech_training_transcript"
            referencedColumns: ["crew_id"]
          },
        ]
      }
      v_training_session_summary: {
        Row: {
          attended_count: number | null
          confirmed_seats: number | null
          course_code: string | null
          course_title: string | null
          end_time: string | null
          instructor_name: string | null
          max_capacity: number | null
          no_show_count: number | null
          pending_offers: number | null
          room_location: string | null
          seats_remaining: number | null
          session_date: string | null
          session_id: string | null
          start_time: string | null
          status: string | null
          venue_name: string | null
          waitlist_count: number | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      accept_labor_call_offer: {
        Args: { p_call_id: string; p_employee_id: string }
        Returns: Json
      }
      acknowledge_call_sheet: {
        Args: {
          p_ack_type?: string
          p_assignment_id: string
          p_device_platform?: string
          p_notes?: string
        }
        Returns: Json
      }
      advance_call_cascade: {
        Args: {
          p_call_id: string
          p_mgty_lookahead_count?: number
          p_offer_ttl_minutes?: number
          p_sort_mode?: string
          p_timezone?: string
        }
        Returns: Json
      }
      apply_pdf_rate_sheet_import: {
        Args: { p_import_id: string }
        Returns: Json
      }
      apply_schedule_sheet_import: {
        Args: { p_import_id: string }
        Returns: Json
      }
      auth_crew_id: { Args: Record<PropertyKey, never>; Returns: string }
      auth_customer_id: { Args: Record<PropertyKey, never>; Returns: string }
      auth_has_mfa: { Args: Record<PropertyKey, never>; Returns: boolean }
      auth_is_admin_or_dispatcher: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      auth_is_steward_for_show: {
        Args: { p_show_id: string }
        Returns: boolean
      }
      auth_user_role: { Args: Record<PropertyKey, never>; Returns: string }
      broadcast_asap_call: {
        Args: { p_blast_limit?: number; p_call_id: string; p_timezone?: string }
        Returns: Json
      }
      cancel_labor_call_with_minimums: {
        Args: { p_call_id: string; p_reason: string; p_timezone?: string }
        Returns: Json
      }
      check_turnaround_violation: {
        Args: {
          p_actual_in: string
          p_crew_id: string
          p_exclude_timecard_id?: string
          p_show_id: string
        }
        Returns: {
          invaded_hours: number
          is_violation: boolean
          prev_actual_out: string
          rest_hours: number
          turnaround_window_hours: number
        }[]
      }
      clone_contract_with_increase: {
        Args: {
          p_new_contract_name: string
          p_new_end_date: string
          p_new_start_date: string
          p_pct_increase: number
          p_source_contract_id: string
        }
        Returns: string
      }
      clone_rate_sheet: {
        Args: {
          p_bump_pct?: number
          p_deactivate_old?: boolean
          p_end: string
          p_new_name: string
          p_source_id: string
          p_start: string
        }
        Returns: string
      }
      export_payroll_batch: {
        Args: {
          p_employer_id: string
          p_export_format?: string
          p_period_end: string
          p_period_start: string
        }
        Returns: Json
      }
      generate_show_invoice: {
        Args: { p_invoice_number?: string; p_show_id: string }
        Returns: string
      }
      get_available_crew_for_call: {
        Args: {
          p_call_id: string
          p_include_unavailable?: boolean
          p_skill_id?: number
          p_sort_mode?: string
          p_timezone?: string
        }
        Returns: {
          cert_expires_on: string
          cert_valid: boolean
          conflict_detail: string
          conflict_type: string
          crew_id: string
          email: string
          full_name: string
          has_skill: boolean
          is_available: boolean
          matched_skill_id: number
          phone: string
          priority_tier: number
          sen_number: number
        }[]
      }
      get_dispatch_roster: {
        Args: { p_skill_id?: number; p_sort_mode?: string }
        Returns: {
          cert_expires_on: string
          cert_valid: boolean
          crew_id: string
          dues_standing: string
          email: string
          full_name: string
          has_skill: boolean
          is_overhire: boolean
          matched_skill_id: number
          phone: string
          priority_tier: number
          roster_classification: string
          sen_number: number
        }[]
      }
      get_dispatch_window_roster: {
        Args: {
          p_call_id: string
          p_filter_mode?: string
          p_skill_id?: number
          p_sort_mode?: string
          p_timezone?: string
        }
        Returns: {
          availability_state: string
          cert_expires_on: string
          cert_valid: boolean
          consecutive_days_in_week: number
          crew_id: string
          current_week_hours: number
          cycle_calls_taken: number
          cycle_offense_points: number
          dues_standing: string
          email: string
          eta_minutes: number
          full_name: string
          has_skill: boolean
          is_overhire: boolean
          matched_skill_id: number
          offer_status: string
          phone: string
          priority_tier: number
          roster_classification: string
          sen_number: number
          status_color: string
          status_reason: string
        }[]
      }
      get_shift_cycle_start_year: { Args: { p_date: string }; Returns: number }
      get_show_dispatch_summary: {
        Args: { p_show_id: string }
        Returns: {
          asap_bid_count: number
          call_end: string
          call_id: string
          call_phase: string
          call_start: string
          confirmed_count: number
          day_off_count: number
          dispatch_status: string
          headcount_needed: number
          mgty_interested_count: number
          offered_count: number
          open_spots: number
          passed_count: number
          position_title: string
        }[]
      }
      get_tech_calendar_events: {
        Args: {
          p_color_mode?: string
          p_crew_id: string
          p_end_date: string
          p_start_date: string
          p_timezone?: string
        }
        Returns: {
          color_token: string
          employer_color: string
          employer_id: string
          employer_name: string
          end_at: string
          event_date: string
          event_id: string
          event_type: string
          related_call_id: string
          related_show_id: string
          related_timecard_id: string
          resolved_accent_hex: string
          resolved_fill_hex: string
          start_at: string
          status: string
          status_hex: string
          subtitle: string
          title: string
          venue_color: string
          venue_id: string
          venue_name: string
        }[]
      }
      instantiate_call_template_for_show: {
        Args: {
          p_base_date: string
          p_show_id: string
          p_template_id: string
          p_timezone?: string
        }
        Returns: number
      }
      is_admin_or_dispatcher: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      log_dispatch_skip_or_override: {
        Args: {
          p_action: string
          p_actor_crew_id?: string
          p_call_id: string
          p_employee_id: string
          p_reason: string
        }
        Returns: Json
      }
      log_recall_or_meal_grace: {
        Args: {
          p_call_id?: string
          p_crew_id: string
          p_event_category: string
          p_minimum_hours?: number
          p_notes?: string
          p_recalled_at?: string
          p_released_at?: string
          p_show_id: string
          p_timecard_id?: string
        }
        Returns: Json
      }
      offer_training_to_crew: {
        Args: {
          p_crew_ids: string[]
          p_expires_hours?: number
          p_session_id: string
        }
        Returns: Json
      }
      record_call_out_or_dismissal: {
        Args: {
          p_action_taken?: string
          p_call_id: string
          p_description: string
          p_dismissal_out_at?: string
          p_employee_id: string
          p_minutes_late?: number
          p_offense_code: string
          p_reported_by_steward_id?: string
          p_restrict_end_date?: string
          p_restrict_scope?: string
          p_timezone?: string
        }
        Returns: Json
      }
      record_training_attendance: {
        Args: {
          p_attendance_status?: string
          p_crew_ids: string[]
          p_passed?: boolean
          p_session_id: string
          p_verified_by?: string
        }
        Returns: Json
      }
      reinstate_crew_restriction: {
        Args: {
          p_new_roster_classification?: string
          p_reinstatement_notes: string
          p_restriction_id: string
        }
        Returns: Json
      }
      respond_to_call_offer: {
        Args: {
          p_call_id: string
          p_employee_id: string
          p_eta_minutes?: number
          p_response_code: number
          p_timezone?: string
        }
        Returns: Json
      }
      respond_to_training_offer: {
        Args: { p_accept: boolean; p_crew_id: string; p_session_id: string }
        Returns: Json
      }
      sign_off_show_date_timecards: {
        Args: { p_show_id: string; p_steward_id: string; p_work_date: string }
        Returns: Json
      }
      sign_off_timecard_and_issue_tear_off: {
        Args: { p_steward_id: string; p_timecard_id: string }
        Returns: string
      }
      validate_call_readiness_before_publish: {
        Args: { p_call_id: string }
        Returns: Json
      }
      void_payroll_export_batch: {
        Args: { p_batch_id: string; p_void_reason: string }
        Returns: Json
      }
    }
    Enums: {
      worker_classification: "W2" | "1099"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      worker_classification: ["W2", "1099"],
    },
  },
} as const
