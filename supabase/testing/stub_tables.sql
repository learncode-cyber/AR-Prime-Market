CREATE TABLE IF NOT EXISTS public."abandoned_carts" (
  "abandoned_at" text,
  "cart" jsonb,
  "id" uuid,
  "user_id" uuid
);
CREATE TABLE IF NOT EXISTS public."ad_accounts" (
  "account_id" uuid,
  "account_name" text,
  "created_at" text,
  "currency" text,
  "id" uuid,
  "is_active" boolean,
  "platform" text
);
CREATE TABLE IF NOT EXISTS public."ad_automation_logs" (
  "action" text,
  "campaign_name" text,
  "created_at" text,
  "external_id" uuid,
  "id" uuid,
  "metrics" jsonb,
  "payload" jsonb,
  "platform" text,
  "reason" text,
  "success" boolean
);
CREATE TABLE IF NOT EXISTS public."ad_automation_settings" (
  "ad_account_id" uuid,
  "created_at" text,
  "enabled" boolean,
  "extra" jsonb,
  "id" uuid,
  "max_cpa" numeric,
  "max_daily_budget" numeric,
  "min_roas" numeric,
  "monitor_window_hours" numeric,
  "platform" text,
  "scale_pct" numeric,
  "scale_roas" numeric,
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."ad_campaigns" (
  "ad_account_id" uuid,
  "ai_created" boolean,
  "ai_notes" text,
  "clicks" numeric,
  "conversions" numeric,
  "cpa" numeric,
  "cpc" numeric,
  "created_at" text,
  "ctr" numeric,
  "daily_budget" numeric,
  "id" uuid,
  "impressions" numeric,
  "name" text,
  "objective" text,
  "platform_campaign_id" uuid,
  "product_ids" text[],
  "revenue" numeric,
  "roas" numeric,
  "status" text,
  "target_audience" jsonb,
  "total_spend" numeric,
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."ad_performance_snapshots" (
  "campaign_id" uuid,
  "clicks" numeric,
  "conversions" numeric,
  "impressions" numeric,
  "revenue" numeric,
  "roas" numeric,
  "snapshot_date" text,
  "spend" numeric
);
CREATE TABLE IF NOT EXISTS public."ad_scaling_state" (
  "campaign_name" text,
  "consecutive_wins" numeric,
  "created_at" text,
  "external_id" uuid,
  "id" uuid,
  "last_budget" numeric,
  "last_cpa" numeric,
  "last_roas" numeric,
  "last_scaled_at" text,
  "platform" text,
  "total_scales" numeric,
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."affiliate_commissions" (
  "affiliate_id" uuid,
  "amount" numeric,
  "created_at" text,
  "currency" text,
  "id" uuid,
  "metadata" jsonb,
  "order_id" uuid,
  "paid_at" text,
  "status" text
);
CREATE TABLE IF NOT EXISTS public."affiliates" (
  "code" text,
  "created_at" text,
  "email" text,
  "id" uuid,
  "name" text,
  "payout_method" text,
  "status" text,
  "updated_at" text,
  "user_id" uuid,
  "website" text
);
CREATE TABLE IF NOT EXISTS public."agent_config" (
  "description" text,
  "id" uuid,
  "key" text,
  "updated_at" text,
  "value" jsonb
);
CREATE TABLE IF NOT EXISTS public."agent_decisions" (
  "created_at" text,
  "decision_type" text,
  "execution_time_ms" numeric,
  "id" uuid,
  "input_data" jsonb,
  "model_used" text,
  "output_data" jsonb,
  "reasoning" text,
  "task_id" uuid,
  "tokens_used" numeric
);
CREATE TABLE IF NOT EXISTS public."agent_learning_logs" (
  "category" text,
  "created_at" text,
  "id" uuid,
  "importance" numeric,
  "is_locked" boolean,
  "key" text,
  "scope" text,
  "source_agent" text,
  "source_ref" text,
  "tags" text[],
  "updated_at" text,
  "value" text
);
CREATE TABLE IF NOT EXISTS public."agent_memory" (
  "confidence" numeric,
  "id" uuid,
  "key" text,
  "last_updated" text,
  "memory_type" text,
  "source" text,
  "value" jsonb
);
CREATE TABLE IF NOT EXISTS public."agent_notifications" (
  "created_at" text,
  "id" uuid,
  "is_read" boolean,
  "message" text,
  "task_id" uuid,
  "title" text,
  "type" text
);
CREATE TABLE IF NOT EXISTS public."agent_proposals" (
  "agent_slug" text,
  "applied_at" text,
  "created_at" text,
  "decided_at" text,
  "decision_note" text,
  "id" uuid,
  "payload" jsonb,
  "payload_kind" text,
  "plan_summary" text,
  "requested_by" text,
  "source" text,
  "status" text,
  "task" text,
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."agent_research_logs" (
  "applied_count" numeric,
  "category" text,
  "created_at" text,
  "id" uuid,
  "key_takeaways" jsonb,
  "model_used" text,
  "source_query" text,
  "summary" text,
  "title" text,
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."agent_tasks" (
  "admin_note" text,
  "approved_at" text,
  "approved_by" text,
  "attempts" numeric,
  "created_at" text,
  "description" text,
  "executed_at" text,
  "expected_outcome" text,
  "id" uuid,
  "last_error" text,
  "payload" jsonb,
  "priority" text,
  "reasoning" text,
  "result" jsonb,
  "scheduled_at" text,
  "status" text,
  "task_type" text,
  "title" text,
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."ai_activity_log" (
  "action" text,
  "created_at" text,
  "details" jsonb,
  "id" uuid,
  "user_id" uuid
);
CREATE TABLE IF NOT EXISTS public."ai_chat_messages" (
  "created_at" text,
  "id" uuid,
  "parts" jsonb,
  "role" text,
  "thread_id" uuid,
  "user_id" uuid
);
CREATE TABLE IF NOT EXISTS public."ai_chat_threads" (
  "created_at" text,
  "id" uuid,
  "title" text,
  "updated_at" text,
  "user_id" uuid
);
CREATE TABLE IF NOT EXISTS public."ai_engine_logs" (
  "completion_tokens" numeric,
  "created_at" text,
  "id" uuid,
  "model_name" text,
  "prompt_tokens" numeric,
  "raw_response" jsonb,
  "user_id" uuid
);
CREATE TABLE IF NOT EXISTS public."ai_knowledge_updates" (
  "applied_at" text,
  "changes" jsonb,
  "id" uuid,
  "source" text
);
CREATE TABLE IF NOT EXISTS public."ai_learning_log" (
  "created_at" text,
  "id" uuid,
  "metrics" jsonb,
  "model_name" text,
  "training_data" jsonb
);
CREATE TABLE IF NOT EXISTS public."ai_marketing_strategies" (
  "created_at" text,
  "id" uuid,
  "is_active" boolean,
  "name" text,
  "parameters" jsonb
);
CREATE TABLE IF NOT EXISTS public."ai_scan_results" (
  "created_at" text,
  "id" uuid,
  "result" jsonb,
  "source_id" uuid,
  "source_type" text,
  "user_id" uuid
);
CREATE TABLE IF NOT EXISTS public."api_call_logs" (
  "created_at" text,
  "duration_ms" numeric,
  "endpoint" text,
  "id" uuid,
  "ip_address" text,
  "key_id" uuid,
  "method" text,
  "request_payload" jsonb,
  "response_payload" jsonb,
  "status_code" numeric
);
CREATE TABLE IF NOT EXISTS public."api_credentials" (
  "created_at" text,
  "credentials" jsonb,
  "id" uuid,
  "is_active" boolean,
  "label" text,
  "provider" text,
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."api_keys" (
  "created_at" text,
  "expires_at" text,
  "id" uuid,
  "key_hash" text,
  "key_name" text,
  "last_used_at" text,
  "scopes" text[],
  "user_id" uuid
);
CREATE TABLE IF NOT EXISTS public."audit_log_export_presets" (
  "columns" text[],
  "created_at" text,
  "filters" jsonb,
  "id" uuid,
  "name" text,
  "updated_at" text,
  "user_id" uuid
);
CREATE TABLE IF NOT EXISTS public."autonomous_staging" (
  "consumed_at" text,
  "consumed_by" text,
  "created_at" text,
  "expires_at" text,
  "id" uuid,
  "importance" numeric,
  "kind" text,
  "payload" jsonb,
  "ref_id" uuid,
  "source" text,
  "status" text,
  "summary" text,
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."blog_categories" (
  "created_at" text,
  "description" text,
  "id" uuid,
  "name" text,
  "slug" text
);
CREATE TABLE IF NOT EXISTS public."blog_comments" (
  "content" text,
  "created_at" text,
  "id" uuid,
  "is_approved" boolean,
  "parent_id" uuid,
  "post_id" uuid,
  "user_id" uuid
);
CREATE TABLE IF NOT EXISTS public."blog_generation_logs" (
  "created_at" text,
  "duration_ms" numeric,
  "error_message" text,
  "id" uuid,
  "keyword" text,
  "post_id" uuid,
  "post_slug" text,
  "post_title" text,
  "status" text,
  "triggered_by" text
);
CREATE TABLE IF NOT EXISTS public."blog_posts" (
  "author_id" uuid,
  "author_name" text,
  "category_id" uuid,
  "content" text,
  "created_at" text,
  "excerpt" text,
  "featured_image_url" text,
  "id" uuid,
  "is_published" boolean,
  "meta_description" text,
  "meta_title" text,
  "published_at" text,
  "seo_keywords" text[],
  "slug" text,
  "tags" text[],
  "title" text,
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."campaigns" (
  "created_at" text,
  "description" text,
  "end_at" text,
  "id" uuid,
  "is_active" boolean,
  "name" text,
  "slug" text,
  "start_at" text
);
CREATE TABLE IF NOT EXISTS public."cart_reminder_logs" (
  "cart_id" uuid,
  "channel" text,
  "id" uuid,
  "sent_at" text,
  "success" boolean
);
CREATE TABLE IF NOT EXISTS public."categories" (
  "created_at" text,
  "description" text,
  "id" uuid,
  "image_url" text,
  "name" text,
  "parent_id" uuid,
  "slug" text
);
CREATE TABLE IF NOT EXISTS public."ceo_directives" (
  "active" boolean,
  "created_at" text,
  "created_by_user_id" uuid,
  "directive" text,
  "id" uuid,
  "importance" numeric,
  "raw_message" text,
  "source" text,
  "tags" text[],
  "topic" text,
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."chat_messages" (
  "created_at" text,
  "id" uuid,
  "message" text,
  "metadata" jsonb,
  "sender_id" uuid,
  "session_id" uuid
);
CREATE TABLE IF NOT EXISTS public."chat_sessions" (
  "created_at" text,
  "id" uuid,
  "status" text,
  "subject" text,
  "updated_at" text,
  "user_id" uuid
);
CREATE TABLE IF NOT EXISTS public."cj_tokens" (
  "access_token" text,
  "created_at" text,
  "expires_at" text,
  "id" uuid,
  "refresh_expires_at" text,
  "refresh_token" text,
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."cj_webhook_events" (
  "cj_pid" text,
  "error_message" text,
  "event_type" text,
  "id" uuid,
  "payload" jsonb,
  "processed_at" text,
  "received_at" text,
  "status" text
);
CREATE TABLE IF NOT EXISTS public."competitor_ad_intel" (
  "ad_angle" text,
  "created_at" text,
  "creative_thumbnail_url" text,
  "cta_url" text,
  "engagement_level" text,
  "hook_rate" numeric,
  "hook_text" text,
  "id" uuid,
  "is_viral" boolean,
  "metrics" jsonb,
  "platform" text,
  "product_ref" text,
  "product_title" text,
  "scanned_at" text
);
CREATE TABLE IF NOT EXISTS public."coupons" (
  "code" text,
  "discount_type" text,
  "discount_value" numeric,
  "expires_at" text,
  "id" uuid,
  "is_active" boolean,
  "min_order_amount" numeric
);
CREATE TABLE IF NOT EXISTS public."dynamic_ui_settings" (
  "component_name" text,
  "created_at" text,
  "css_classes" text,
  "custom_js" text,
  "id" uuid,
  "is_active" boolean,
  "json_data" jsonb,
  "prompt" text,
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."email_logs" (
  "body" text,
  "id" uuid,
  "last_error" text,
  "max_retries" numeric,
  "next_retry_at" text,
  "retry_count" numeric,
  "sent_at" text,
  "status" text,
  "subject" text,
  "to_address" text
);
CREATE TABLE IF NOT EXISTS public."fake_order_events" (
  "created_at" text,
  "district" text,
  "event_type" text,
  "id" uuid,
  "name" text,
  "path" text,
  "product_id" uuid,
  "product_title" text,
  "session_id" uuid
);
CREATE TABLE IF NOT EXISTS public."fake_order_settings" (
  "display_seconds" numeric,
  "districts" text[],
  "id" uuid,
  "interval_seconds" numeric,
  "is_enabled" boolean,
  "names" text[],
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."faq_categories" (
  "created_at" text,
  "id" uuid,
  "name" text,
  "slug" text
);
CREATE TABLE IF NOT EXISTS public."faq_items" (
  "answer" text,
  "category_id" uuid,
  "created_at" text,
  "id" uuid,
  "question" text
);
CREATE TABLE IF NOT EXISTS public."feature_flags" (
  "category" text,
  "description" text,
  "is_enabled" boolean,
  "key" text,
  "label" text,
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."help_articles" (
  "category_id" uuid,
  "content" text,
  "created_at" text,
  "id" uuid,
  "slug" text,
  "title" text,
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."help_categories" (
  "created_at" text,
  "id" uuid,
  "name" text,
  "slug" text
);
CREATE TABLE IF NOT EXISTS public."home_category_card_items" (
  "card_id" uuid,
  "created_at" text,
  "id" uuid,
  "image_url" text,
  "label" text,
  "position" numeric,
  "search_query" text,
  "target_slug" text
);
CREATE TABLE IF NOT EXISTS public."home_category_cards" (
  "created_at" text,
  "cta_label" text,
  "id" uuid,
  "is_active" boolean,
  "position" numeric,
  "target_slug" text,
  "title" text,
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."import_logs" (
  "error_message" text,
  "external_id" uuid,
  "id" uuid,
  "imported_at" text,
  "input_url" text,
  "product_id" uuid,
  "source" text,
  "status" text
);
CREATE TABLE IF NOT EXISTS public."imported_products" (
  "category_id" uuid,
  "category_name" text,
  "cj_pid" text,
  "created_at" text,
  "id" uuid,
  "imported_at" text,
  "last_synced_at" text,
  "product_description" text,
  "product_image" text,
  "product_name" text,
  "product_name_en" text,
  "product_status" numeric,
  "sell_price" numeric,
  "stock_info" jsonb,
  "variants" jsonb
);
CREATE TABLE IF NOT EXISTS public."integration_secrets" (
  "api_key" text,
  "provider" text,
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."integration_settings" (
  "created_at" text,
  "extra_config" jsonb,
  "id" uuid,
  "is_active" boolean,
  "notes" text,
  "provider" text,
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."marketing_blasts" (
  "agent_task_id" uuid,
  "body" text,
  "channel" text,
  "completed_at" text,
  "created_at" text,
  "error_message" text,
  "failure_count" numeric,
  "id" uuid,
  "metadata" jsonb,
  "recipient_count" numeric,
  "status" text,
  "subject" text,
  "success_count" numeric,
  "triggered_by" text
);
CREATE TABLE IF NOT EXISTS public."marketing_campaigns" (
  "ai_created" boolean,
  "ai_reasoning" text,
  "clicked" numeric,
  "content" text,
  "converted" numeric,
  "created_at" text,
  "delivered" numeric,
  "id" uuid,
  "name" text,
  "opened" numeric,
  "revenue_attributed" numeric,
  "scheduled_at" text,
  "sent_at" text,
  "status" text,
  "subject" text,
  "target_segment" jsonb,
  "total_recipients" numeric,
  "type" text
);
CREATE TABLE IF NOT EXISTS public."marketing_trackers" (
  "id" uuid,
  "is_active" boolean,
  "provider" text,
  "script_code" text,
  "tracker_id" uuid,
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."mfa_recovery_codes" (
  "code_hash" text,
  "created_at" text,
  "id" uuid,
  "used_at" text,
  "user_id" uuid
);
CREATE TABLE IF NOT EXISTS public."order_items" (
  "cogs" numeric,
  "created_at" text,
  "id" uuid,
  "image_url" text,
  "order_id" uuid,
  "product_id" uuid,
  "product_title" text,
  "quantity" numeric,
  "supplier_product_id" uuid,
  "supplier_variant_id" uuid,
  "title" text,
  "total_price" numeric,
  "unit_price" numeric,
  "variant_id" uuid,
  "variant_label" text,
  "variant_title" text
);
CREATE TABLE IF NOT EXISTS public."orders" (
  "admin_note" text,
  "courier_consignment_id" uuid,
  "created_at" text,
  "currency" text,
  "customer_country_code" text,
  "customer_email" text,
  "customer_name" text,
  "customer_note" text,
  "customer_phone" text,
  "discount_amount" numeric,
  "estimated_delivery" text,
  "fulfillment_channel" text,
  "fulfillment_status" text,
  "guest_email" text,
  "guest_token" text,
  "id" uuid,
  "order_number" text,
  "payment_method" text,
  "payment_status" text,
  "shipping_address" text,
  "shipping_city" text,
  "shipping_country" text,
  "shipping_country_name" text,
  "shipping_fee" numeric,
  "shipping_line1" text,
  "shipping_line2" text,
  "shipping_postal_code" text,
  "shipping_state" text,
  "status" text,
  "subtotal" numeric,
  "supplier_order_id" uuid,
  "total_amount" numeric,
  "tracking_number" text,
  "tracking_url" text,
  "updated_at" text,
  "user_id" uuid
);
CREATE TABLE IF NOT EXISTS public."payment_methods" (
  "created_at" text,
  "deposit_link" text,
  "display_name" text,
  "display_name_bn" text,
  "icon_name" text,
  "id" uuid,
  "instructions" text,
  "instructions_bn" text,
  "is_active" boolean,
  "method_key" text,
  "sort_order" numeric,
  "updated_at" text,
  "wallet_address" text
);
CREATE TABLE IF NOT EXISTS public."pending_product_approvals" (
  "approved_product_id" uuid,
  "audit" jsonb,
  "brief" jsonb,
  "category_id" uuid,
  "created_at" text,
  "decided_at" text,
  "decided_by" text,
  "error_message" text,
  "id" uuid,
  "preview" jsonb,
  "source_product_id" uuid,
  "source_provider" text,
  "source_url" text,
  "status" public.pending_approval_status,
  "suggested_markup_pct" numeric,
  "telegram_chat_id" uuid,
  "telegram_message_id" numeric,
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."product_images" (
  "alt_text" text,
  "created_at" text,
  "id" uuid,
  "is_primary" boolean,
  "position" numeric,
  "product_id" uuid,
  "url" text
);
CREATE TABLE IF NOT EXISTS public."product_landing_copy" (
  "created_at" text,
  "faqs" jsonb,
  "generated_by" text,
  "headline" text,
  "id" uuid,
  "pain_points" jsonb,
  "product_id" uuid,
  "reviews" jsonb,
  "subheadline" text,
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."product_reviews" (
  "created_at" text,
  "id" uuid,
  "is_approved" boolean,
  "product_id" uuid,
  "rating" numeric,
  "review_text" text,
  "updated_at" text,
  "user_id" uuid
);
CREATE TABLE IF NOT EXISTS public."product_variants" (
  "additional_price" numeric,
  "cogs" numeric,
  "created_at" text,
  "external_variant_id" uuid,
  "id" uuid,
  "image_url" text,
  "is_available" boolean,
  "name" text,
  "option1_name" text,
  "option1_value" text,
  "option2_name" text,
  "option2_value" text,
  "product_id" uuid,
  "retail_price" numeric,
  "sku" text,
  "stock_quantity" numeric,
  "title" text,
  "value" text
);
CREATE TABLE IF NOT EXISTS public."products" (
  "category_id" uuid,
  "cogs" numeric,
  "compare_at_price" numeric,
  "created_at" text,
  "currency" text,
  "description" text,
  "dimensions" jsonb,
  "external_id" uuid,
  "gallery_urls" text[],
  "id" uuid,
  "is_active" boolean,
  "last_stock_sync" text,
  "price" numeric,
  "rating" numeric,
  "review_count" numeric,
  "shipping_cost" numeric,
  "sku" text,
  "slug" text,
  "source" text,
  "source_product_id" uuid,
  "source_provider" text,
  "source_url" text,
  "status" text,
  "stock_quantity" numeric,
  "stock_status" text,
  "supplier_url" text,
  "tags" text[],
  "target_markets" text[],
  "title" text,
  "updated_at" text,
  "weight_kg" numeric
);
CREATE TABLE IF NOT EXISTS public."profiles" (
  "avatar_url" text,
  "bio" text,
  "created_at" text,
  "date_of_birth" text,
  "email" text,
  "full_name" text,
  "gender" text,
  "id" uuid,
  "marketing_opt_in" boolean,
  "phone" text,
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."promotions" (
  "created_at" text,
  "discount_value" numeric,
  "id" uuid,
  "is_active" boolean,
  "name" text
);
CREATE TABLE IF NOT EXISTS public."push_subscriptions" (
  "auth" text,
  "created_at" text,
  "endpoint" text,
  "id" uuid,
  "last_used_at" text,
  "p256dh" text,
  "user_agent" text,
  "user_id" uuid
);
CREATE TABLE IF NOT EXISTS public."researched_products" (
  "ai_reasoning" text,
  "ai_score" numeric,
  "category" text,
  "competition_analysis" jsonb,
  "created_at" text,
  "description" text,
  "external_url" text,
  "id" uuid,
  "images" text[],
  "imported_product_id" uuid,
  "profit_margin" numeric,
  "source" text,
  "status" text,
  "suggested_price" numeric,
  "supplier_price" numeric,
  "title" text,
  "trend_data" jsonb
);
CREATE TABLE IF NOT EXISTS public."response_cache" (
  "cache_key" text,
  "expires_at" text,
  "hit_count" numeric,
  "payload" jsonb,
  "rendered" text,
  "state_hash" text,
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."return_requests" (
  "admin_notes" text,
  "created_at" text,
  "description" text,
  "id" uuid,
  "order_id" uuid,
  "photo_urls" text[],
  "processed_at" text,
  "reason" text,
  "reason_category" text,
  "refunded_at" text,
  "status" text,
  "user_id" uuid
);
CREATE TABLE IF NOT EXISTS public."security_events" (
  "created_at" text,
  "details" jsonb,
  "endpoint" text,
  "id" uuid,
  "ip_address" text,
  "kind" text,
  "patch_proposal_id" uuid,
  "resolved" boolean,
  "severity" public.security_threat_level,
  "source" text,
  "user_agent" text,
  "user_id" uuid
);
CREATE TABLE IF NOT EXISTS public."security_scan_runs" (
  "created_at" text,
  "duration_ms" numeric,
  "events_detected" numeric,
  "id" uuid,
  "patches_queued" numeric,
  "summary" jsonb,
  "trigger" text
);
CREATE TABLE IF NOT EXISTS public."sensitive_field_access_logs" (
  "context" text,
  "created_at" text,
  "fields" text[],
  "id" uuid,
  "ip_address" text,
  "record_ids" text[],
  "row_count" numeric,
  "table_name" text,
  "user_agent" text,
  "user_id" uuid
);
CREATE TABLE IF NOT EXISTS public."seo_scan_config" (
  "auto_rescan_enabled" boolean,
  "base_url" text,
  "id" uuid,
  "pagespeed_enabled" boolean,
  "schedule_cron" text,
  "singleton" boolean,
  "target_urls" jsonb,
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."seo_scan_findings" (
  "category" text,
  "check_id" uuid,
  "created_at" text,
  "fix_hint" text,
  "id" uuid,
  "message" text,
  "raw" jsonb,
  "run_id" uuid,
  "severity" text,
  "url" text
);
CREATE TABLE IF NOT EXISTS public."seo_scan_runs" (
  "deploy_id" uuid,
  "fail_count" numeric,
  "finished_at" text,
  "id" uuid,
  "notes" text,
  "pass_count" numeric,
  "score" numeric,
  "started_at" text,
  "trigger" text,
  "warn_count" numeric
);
CREATE TABLE IF NOT EXISTS public."shipping_rates" (
  "base_cost" numeric,
  "created_at" text,
  "id" uuid,
  "is_active" boolean,
  "max_days" numeric,
  "min_days" numeric,
  "per_kg_cost" numeric,
  "shipping_type" text,
  "zone_name" text
);
CREATE TABLE IF NOT EXISTS public."site_content" (
  "content_data" jsonb,
  "created_at" text,
  "id" uuid,
  "is_active" boolean,
  "section_name" text
);
CREATE TABLE IF NOT EXISTS public."stock_sync_logs" (
  "created_at" text,
  "error_message" text,
  "id" uuid,
  "new_stock" numeric,
  "old_stock" numeric,
  "product_id" uuid,
  "provider" text,
  "status" text
);
CREATE TABLE IF NOT EXISTS public."storage_logs" (
  "attempts" numeric,
  "bucket" text,
  "created_at" text,
  "destination_url" text,
  "error_message" text,
  "event_type" text,
  "id" uuid,
  "metadata" jsonb,
  "r2_key" text,
  "size_bytes" numeric,
  "source_path" text,
  "status" text,
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."sub_agents" (
  "capabilities" text[],
  "created_at" text,
  "display_name" text,
  "failure_count" numeric,
  "id" uuid,
  "is_active" boolean,
  "last_error" text,
  "last_invoked_at" text,
  "payload_kind" text,
  "role_title" text,
  "slug" text,
  "success_count" numeric,
  "system_prompt" text,
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."suppliers" (
  "api_endpoint" text,
  "api_key_ref" text,
  "created_at" text,
  "id" uuid,
  "is_active" boolean,
  "last_sync_at" text,
  "name" text,
  "provider" text
);
CREATE TABLE IF NOT EXISTS public."support_tickets" (
  "created_at" text,
  "id" uuid,
  "status" text,
  "subject" text,
  "ticket_number" text,
  "user_id" uuid
);
CREATE TABLE IF NOT EXISTS public."telegram_chat_history" (
  "content" text,
  "created_at" text,
  "id" uuid,
  "role" text,
  "user_id" uuid
);
CREATE TABLE IF NOT EXISTS public."telegram_file_ingest" (
  "chat_id" uuid,
  "created_at" text,
  "error" text,
  "file_id" uuid,
  "file_name" text,
  "id" uuid,
  "mime_type" text,
  "proposal_id" uuid,
  "size_bytes" numeric,
  "status" text,
  "storage_path" text,
  "target_agent" text,
  "task" text,
  "text_preview" text,
  "updated_at" text,
  "user_id" uuid
);
CREATE TABLE IF NOT EXISTS public."tracking_pixels" (
  "id" uuid,
  "is_active" boolean,
  "pixel_id" uuid,
  "pixel_name" text
);
CREATE TABLE IF NOT EXISTS public."translations" (
  "content_key" text,
  "created_at" text,
  "id" uuid,
  "language_code" text,
  "translated_text" text
);
CREATE TABLE IF NOT EXISTS public."user_addresses" (
  "city" text,
  "country_code" text,
  "country_name" text,
  "created_at" text,
  "full_name" text,
  "id" uuid,
  "is_default" boolean,
  "label" text,
  "line1" text,
  "line2" text,
  "phone" text,
  "postal_code" text,
  "state" text,
  "updated_at" text,
  "user_id" uuid
);
CREATE TABLE IF NOT EXISTS public."user_roles" (
  "id" uuid,
  "role" public.app_role,
  "user_id" uuid
);
CREATE TABLE IF NOT EXISTS public."viral_alerts" (
  "auto_suggested" boolean,
  "id" uuid,
  "intel_id" uuid,
  "message" text,
  "notified_at" text,
  "pending_approval_id" uuid,
  "product_ref" text
);
CREATE TABLE IF NOT EXISTS public."voice_agent_settings" (
  "delay_seconds" numeric,
  "enabled" boolean,
  "id" uuid,
  "script_template" text,
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."voice_call_logs" (
  "created_at" text,
  "customer_name" text,
  "dtmf_digit" text,
  "id" uuid,
  "order_id" uuid,
  "phone" text,
  "provider" text,
  "script" text,
  "status" text,
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."voice_call_queue" (
  "attempts" numeric,
  "created_at" text,
  "id" uuid,
  "last_error" text,
  "order_id" uuid,
  "scheduled_at" text,
  "status" text,
  "updated_at" text
);
CREATE TABLE IF NOT EXISTS public."webhook_delivery_logs" (
  "delivered_at" text,
  "event_type" text,
  "id" uuid,
  "payload" jsonb,
  "response_body" text,
  "response_status" numeric,
  "retry_count" numeric,
  "webhook_id" uuid
);
CREATE TABLE IF NOT EXISTS public."webhook_secrets" (
  "secret" text,
  "webhook_id" uuid
);
CREATE TABLE IF NOT EXISTS public."webhooks" (
  "created_at" text,
  "event_types" text[],
  "id" uuid,
  "is_active" boolean,
  "target_url" text,
  "user_id" uuid
);
CREATE TABLE IF NOT EXISTS public."wishlists" (
  "created_at" text,
  "id" uuid,
  "product_id" uuid,
  "user_id" uuid
);
