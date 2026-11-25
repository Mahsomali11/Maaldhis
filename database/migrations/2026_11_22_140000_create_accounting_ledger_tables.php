<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Additive Phase 2 Step 2 accounting schema:
     * chart_of_accounts, journal_entries, and journal_lines.
     */
    public function up(): void
    {
        if (!Schema::hasTable('chart_of_accounts')) {
            Schema::create('chart_of_accounts', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id');
                $table->string('code', 32);
                $table->string('name', 255);
                $table->string('category', 32); // asset | liability | equity | revenue | cogs | expense
                $table->string('sub_type', 64)->nullable();
                $table->string('normal_balance', 16); // debit | credit
                $table->uuid('payment_account_id')->nullable();
                $table->boolean('is_system')->default(true);
                $table->boolean('is_active')->default(true);
                $table->timestamps();

                $table->foreign('store_id', 'fk_coa_store')
                    ->references('id')->on('stores')
                    ->onDelete('cascade');
                $table->foreign('payment_account_id', 'fk_coa_payment_account')
                    ->references('id')->on('payment_accounts')
                    ->onDelete('set null');

                $table->unique(['store_id', 'code'], 'uq_coa_store_code');
                $table->index(['store_id', 'category', 'is_active'], 'idx_coa_store_cat_active');
                $table->index(['store_id', 'sub_type'], 'idx_coa_store_subtype');
                $table->index(['store_id', 'payment_account_id'], 'idx_coa_store_payacc');
            });
        }

        if (!Schema::hasTable('journal_entries')) {
            Schema::create('journal_entries', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id');
                $table->string('entry_number', 64);
                $table->date('entry_date');
                $table->string('reference_type', 64);
                $table->string('reference_id', 64)->nullable();
                $table->string('event_key', 64)->default('posted');
                $table->text('memo')->nullable();
                $table->string('status', 16)->default('posted'); // posted | voided
                $table->uuid('reversed_entry_id')->nullable();
                $table->boolean('is_manual')->default(false);
                $table->uuid('created_by')->nullable();
                $table->timestamp('posted_at')->nullable();
                $table->timestamps();

                $table->foreign('store_id', 'fk_je_store')
                    ->references('id')->on('stores')
                    ->onDelete('cascade');

                $table->unique(['store_id', 'entry_number'], 'uq_je_store_entry_number');
                $table->unique(['store_id', 'reference_type', 'reference_id', 'event_key'], 'uq_je_store_ref_event');
                $table->index(['store_id', 'entry_date', 'status'], 'idx_je_store_date_status');
                $table->index(['reversed_entry_id'], 'idx_je_reversed_entry');
                $table->index(['created_by'], 'idx_je_created_by');
            });

            Schema::table('journal_entries', function (Blueprint $table) {
                $table->foreign('reversed_entry_id', 'fk_je_reversed_entry')
                    ->references('id')->on('journal_entries')
                    ->onDelete('set null');
            });
        }

        if (!Schema::hasTable('journal_lines')) {
            Schema::create('journal_lines', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('journal_entry_id');
                $table->uuid('store_id');
                $table->uuid('account_id');
                $table->decimal('debit', 15, 2)->default(0.00);
                $table->decimal('credit', 15, 2)->default(0.00);
                $table->string('party_type', 32)->nullable();
                $table->uuid('party_id')->nullable();
                $table->string('description', 500)->nullable();
                $table->timestamps();

                $table->foreign('journal_entry_id', 'fk_jl_entry')
                    ->references('id')->on('journal_entries')
                    ->onDelete('cascade');
                $table->foreign('store_id', 'fk_jl_store')
                    ->references('id')->on('stores')
                    ->onDelete('cascade');
                $table->foreign('account_id', 'fk_jl_account')
                    ->references('id')->on('chart_of_accounts')
                    ->onDelete('restrict');

                $table->index(['journal_entry_id'], 'idx_jl_entry_id');
                $table->index(['store_id', 'account_id'], 'idx_jl_store_account');
                $table->index(['store_id', 'party_type', 'party_id'], 'idx_jl_store_party');
            });
        }
    }

    /**
     * Reverse the additive accounting schema migrations cleanly.
     */
    public function down(): void
    {
        Schema::dropIfExists('journal_lines');

        if (Schema::hasTable('journal_entries')) {
            Schema::table('journal_entries', function (Blueprint $table) {
                $table->dropForeign('fk_je_reversed_entry');
            });
            Schema::dropIfExists('journal_entries');
        }

        Schema::dropIfExists('chart_of_accounts');
    }
};

