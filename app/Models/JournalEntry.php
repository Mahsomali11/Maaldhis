<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class JournalEntry extends Model
{
    use HasUuids;

    protected $table = 'journal_entries';
    protected $guarded = [];

    protected $casts = [
        'entry_date' => 'date:Y-m-d',
        'posted_at' => 'datetime',
        'is_manual' => 'boolean',
    ];

    protected static function booted(): void
    {
        static::updating(function (JournalEntry $entry) {
            // Immutable journal audit guarantee: once posted/voided, only a 'posted' -> 'voided'
            // status transition is permitted (all ledger figures remain untouched via reversal entries).
            $dirty = array_keys($entry->getDirty());
            $disallowed = array_diff($dirty, ['status', 'updated_at']);
            if (!empty($disallowed)) {
                throw new \RuntimeException('Posted journal entries are immutable and cannot be altered.');
            }
            $originalStatus = (string) $entry->getOriginal('status');
            if ($originalStatus === 'voided' && $entry->status !== 'voided') {
                throw new \RuntimeException('Voided journal entries cannot be reopened.');
            }
        });

        static::deleting(function () {
            throw new \RuntimeException('Posted journal entries are immutable and must be voided via reversal entry.');
        });
    }

    public function store()
    {
        return $this->belongsTo(Store::class, 'store_id');
    }

    public function lines()
    {
        return $this->hasMany(JournalLine::class, 'journal_entry_id');
    }

    public function reversedEntry()
    {
        return $this->belongsTo(JournalEntry::class, 'reversed_entry_id');
    }

    public function reversalEntries()
    {
        return $this->hasMany(JournalEntry::class, 'reversed_entry_id');
    }

    public function creator()
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}

