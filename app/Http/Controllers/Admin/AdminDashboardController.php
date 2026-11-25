<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class AdminDashboardController extends Controller
{
    /**
     * Display the Platform Administration Dashboard.
     */
    public function index(Request $request): Response
    {
        return Inertia::render('admin/AdminDashboardPage');
    }
}

