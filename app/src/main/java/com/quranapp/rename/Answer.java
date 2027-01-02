package com.quranapp.rename;

import android.content.*;

/** What Android's installer says. */
public class Answer extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) { MainActivity.answered(i); }
}
