<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class SystemAnnouncement extends Model
{
    use HasUuids;

    protected $table = 'system_announcements';
    protected $guarded = [];

    protected $casts = [
        'is_active' => 'boolean',
    ];
}

