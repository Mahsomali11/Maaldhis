<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations for the Modular International Standard Pharmacy & Dispensary Module.
     */
    public function up(): void
    {
        // 1. Store feature flag: has_pharmacy_module
        if (Schema::hasTable('stores')) {
            Schema::table('stores', function (Blueprint $table) {
                if (!Schema::hasColumn('stores', 'has_pharmacy_module')) {
                    $table->boolean('has_pharmacy_module')->default(false)->after('business_type');
                }
            });
        }

        // 2. Pharmacy Medicines / Drug Catalog (Brand & Generic Dual-Naming)
        if (!Schema::hasTable('pharmacy_medicines')) {
            Schema::create('pharmacy_medicines', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->string('brand_name')->index();
                $table->string('generic_name')->index();
                $table->string('barcode')->nullable()->index();
                $table->string('sku')->nullable()->index();
                $table->string('category')->nullable()->index();
                $table->string('dosage_form')->nullable(); // Tablet, Capsule, Syrup, Injection, etc.
                $table->string('strength')->nullable();    // 500mg, 250mg/5ml, 10mg, etc.
                $table->string('manufacturer')->nullable();
                $table->boolean('requires_prescription')->default(false); // Rx vs OTC
                $table->decimal('reorder_level', 12, 3)->default(10.000);
                $table->string('storage_conditions')->nullable(); // Room Temperature, Refrigerated, etc.
                $table->text('description')->nullable();
                $table->boolean('is_active')->default(true);
                $table->timestamps();
            });
        }

        // 3. Packaging & Multi-Unit Hierarchy (e.g. 1 Box = 10 Strips = 100 Tablets)
        if (!Schema::hasTable('pharmacy_units')) {
            Schema::create('pharmacy_units', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->uuid('medicine_id')->index();
                $table->string('unit_name'); // Box, Strip, Tablet, Bottle, Vial, etc.
                $table->boolean('is_base_unit')->default(false); // Smallest unit of inventory
                $table->decimal('multiplier_to_base', 12, 3)->default(1.000); // How many base units this unit contains
                $table->decimal('price', 12, 2)->default(0.00); // Retail selling price for this packaging
                $table->decimal('cost_price', 12, 2)->nullable();
                $table->string('barcode')->nullable();
                $table->boolean('is_default_selling')->default(false);
                $table->timestamps();
            });
        }

        // 4. Batch/Lot & Expiry Tracking (FEFO - First Expired, First Out)
        if (!Schema::hasTable('pharmacy_batches')) {
            Schema::create('pharmacy_batches', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->uuid('medicine_id')->index();
                $table->string('batch_number')->index();
                $table->date('expiry_date')->index();
                $table->date('manufacturing_date')->nullable();
                $table->decimal('initial_quantity_base', 12, 3)->default(0.000);
                $table->decimal('current_stock_base', 12, 3)->default(0.000);
                $table->decimal('cost_per_base_unit', 12, 4)->default(0.0000);
                $table->string('supplier_name')->nullable();
                $table->uuid('supplier_id')->nullable();
                $table->string('status')->default('active'); // active, quarantined, expired, depleted
                $table->text('notes')->nullable();
                $table->timestamps();
            });
        }

        // 5. Prescriptions (Digital Clinic/Doctor Integration)
        if (!Schema::hasTable('prescriptions')) {
            Schema::create('prescriptions', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->uuid('patient_id')->nullable()->index();
                $table->string('patient_name');
                $table->string('patient_phone')->nullable();
                $table->uuid('doctor_id')->nullable();
                $table->string('doctor_name')->nullable();
                $table->string('prescription_number')->index();
                $table->text('diagnosis')->nullable();
                $table->string('status')->default('pending')->index(); // pending, partially_dispensed, dispensed, cancelled
                $table->text('notes')->nullable();
                $table->timestamp('dispensed_at')->nullable();
                $table->string('dispensed_by')->nullable();
                $table->timestamps();
            });
        }

        // 6. Prescription Line Items
        if (!Schema::hasTable('prescription_items')) {
            Schema::create('prescription_items', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('prescription_id')->index();
                $table->uuid('medicine_id')->nullable()->index();
                $table->string('medicine_name');
                $table->string('generic_name')->nullable();
                $table->string('dosage')->nullable();      // e.g. 1 Tablet
                $table->string('frequency')->nullable();   // e.g. TDS (3x daily)
                $table->string('duration')->nullable();    // e.g. 5 days
                $table->decimal('quantity', 12, 3)->default(1.000);
                $table->string('unit_name')->default('Tablet');
                $table->text('instructions')->nullable();  // e.g. Take after food
                $table->boolean('is_dispensed')->default(false);
                $table->timestamps();
            });
        }

        // 7. Pharmacy Sales & Dispensary Ledgers
        if (!Schema::hasTable('pharmacy_sales')) {
            Schema::create('pharmacy_sales', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('store_id')->index();
                $table->uuid('prescription_id')->nullable()->index();
                $table->uuid('patient_id')->nullable()->index();
                $table->string('patient_name')->nullable();
                $table->string('invoice_number')->index();
                $table->decimal('total_amount', 12, 2)->default(0.00);
                $table->decimal('discount_amount', 12, 2)->default(0.00);
                $table->decimal('net_amount', 12, 2)->default(0.00);
                $table->decimal('paid_amount', 12, 2)->default(0.00);
                $table->decimal('balance_amount', 12, 2)->default(0.00);
                $table->string('payment_status')->default('paid'); // paid, partial, unpaid
                $table->string('payment_method')->nullable();
                $table->uuid('payment_account_id')->nullable();
                $table->string('dispensed_by')->nullable();
                $table->text('notes')->nullable();
                $table->timestamps();
            });
        }

        // 8. Pharmacy Sale Items (Tracks dispensed packaging, batch & FEFO stock deduction)
        if (!Schema::hasTable('pharmacy_sale_items')) {
            Schema::create('pharmacy_sale_items', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('pharmacy_sale_id')->index();
                $table->uuid('medicine_id')->index();
                $table->uuid('batch_id')->nullable()->index();
                $table->string('medicine_name');
                $table->string('generic_name')->nullable();
                $table->string('batch_number')->nullable();
                $table->date('expiry_date')->nullable();
                $table->string('unit_name');
                $table->decimal('quantity', 12, 3)->default(1.000);
                $table->decimal('multiplier_to_base', 12, 3)->default(1.000);
                $table->decimal('base_quantity_deducted', 12, 3)->default(1.000);
                $table->decimal('unit_price', 12, 2)->default(0.00);
                $table->decimal('total_price', 12, 2)->default(0.00);
                $table->timestamps();
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('pharmacy_sale_items');
        Schema::dropIfExists('pharmacy_sales');
        Schema::dropIfExists('prescription_items');
        Schema::dropIfExists('prescriptions');
        Schema::dropIfExists('pharmacy_batches');
        Schema::dropIfExists('pharmacy_units');
        Schema::dropIfExists('pharmacy_medicines');

        if (Schema::hasTable('stores') && Schema::hasColumn('stores', 'has_pharmacy_module')) {
            Schema::table('stores', function (Blueprint $table) {
                $table->dropColumn('has_pharmacy_module');
            });
        }
    }
};

