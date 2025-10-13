'use client';

import { AuthGuard } from '@/components/AuthGuard';
import { Navbar } from '@/components/Navbar';
import { Sidebar } from '@/components/Sidebar';
import { Toaster } from '@/components/ui/toaster';
import { useState } from 'react';
import { 
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerDescription,
} from '@/components/ui/drawer';

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <AuthGuard>
      <div className="min-h-screen bg-background">
        {/* Navigation */}
        <Navbar 
          onMenuClick={() => setSidebarOpen(true)}
          showMenuButton
        />

        {/* Main Content */}
        <div className="flex">
          {/* Desktop Sidebar */}
          <aside className="hidden md:block w-80 border-r bg-card/50 h-[calc(100vh-3.5rem)] overflow-y-auto">
            <div className="p-4">
              <Sidebar />
            </div>
          </aside>

          {/* Mobile Sidebar */}
          <Drawer open={sidebarOpen} onOpenChange={setSidebarOpen}>
            <DrawerContent>
              <DrawerHeader>
                <DrawerTitle>Documents</DrawerTitle>
                <DrawerDescription>
                  Manage and browse your uploaded documents
                </DrawerDescription>
              </DrawerHeader>
              <div className="px-4 pb-4">
                <Sidebar />
              </div>
            </DrawerContent>
          </Drawer>

          {/* Main Content Area */}
          <main className="flex-1 min-h-[calc(100vh-3.5rem)] p-4 md:p-6">
            <div className="max-w-7xl mx-auto">
              {children}
            </div>
          </main>
        </div>

        {/* Toast Notifications */}
        <Toaster />
      </div>
    </AuthGuard>
  );
}