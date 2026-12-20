package com.liutiyun.atomic.ui

import android.os.Bundle
import androidx.appcompat.app.AppCompatActivity
import com.liutiyun.atomic.BuildConfig
import com.liutiyun.atomic.R
import com.liutiyun.atomic.databinding.ActivityMainBinding
import com.liutiyun.atomic.xposed.ModuleStatus

class MainActivity : AppCompatActivity() {

    private lateinit var binding: ActivityMainBinding

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        val active = ModuleStatus.isModuleActive()
        val version = ModuleStatus.getActiveVersion().ifBlank { BuildConfig.VERSION_NAME }
        binding.tvStatus.text = if (active) {
            getString(R.string.status_active, version)
        } else {
            getString(R.string.status_inactive)
        }
    }
}
