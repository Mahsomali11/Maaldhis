<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class JournalLine extends Model
{
    use HasUuids;

    protected $table = 'journal_lines';
    protected $guarded = [];

    protected $casts = [
        'debit' => 'float',
        'credit' => 'float',
    ];

    protected static function booted(): void
    {
        static::updating(function () {
            throw new \RuntimeException('Journal lines are immutable and cannot be modified.');
        });

        static::deleting(function () {
            throw new \RuntimeException('Journal lines are immutable and cannot be deleted.');
        });
    }

    public function journalEntry()
    {
        return $this->belongsTo(JournalEntry::class, 'journal_entry_id');
    }

    public function account()
    {
        return $this->belongsTo(ChartOfAccount::class, 'account_id');
    }

    public function store()
    {
        return $this->belongsTo(Store::class, 'store_id');
    }
}

