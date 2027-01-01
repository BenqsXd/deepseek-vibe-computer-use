using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace DshCuaFixture
{
    internal sealed class DoubleBufferedPanel : Panel
    {
        [DllImport("user32.dll", EntryPoint = "GetClassLongPtrW")]
        private static extern IntPtr GetClassLongPtr(IntPtr window, int index);

        [DllImport("user32.dll", EntryPoint = "SetClassLongPtrW")]
        private static extern IntPtr SetClassLongPtr(IntPtr window, int index, IntPtr value);

        public DoubleBufferedPanel()
        {
            DoubleBuffered = true;
            ResizeRedraw = true;
            SetStyle(ControlStyles.StandardClick | ControlStyles.StandardDoubleClick, true);
        }

        protected override void OnHandleCreated(EventArgs args)
        {
            base.OnHandleCreated(args);
            const int classStyle = -26;
            const long doubleClicks = 0x0008;
            SetClassLongPtr(Handle, classStyle, new IntPtr(GetClassLongPtr(Handle, classStyle).ToInt64() | doubleClicks));
        }
    }

    public sealed class FixtureForm : Form
    {
        private readonly TextBox inputTextBox;
        private readonly Button actionButton;
        private readonly CheckBox toggleCheckBox;
        private readonly ComboBox choiceComboBox;
        private readonly ListBox itemListBox;
        private readonly DoubleBufferedPanel pointerPanel;
        private readonly Label actionStatusLabel;
        private readonly Label pointerButtonLabel;
        private readonly Label pointerClickLabel;
        private readonly Label buttonCountLabel;
        private readonly Label selectionStatusLabel;
        private readonly Label keyStatusLabel;
        private readonly Timer selectionTimer;
        private int buttonClicks;
        private int pointerClickEvents;
        private long lastPointerClickTicks;
        private bool pointerDown;
        private Point pointerStart;
        private Point pointerCurrent;
        private MouseButtons pointerButton;

        public FixtureForm()
        {
            Name = "DshCuaFixtureForm";
            Text = "DSH CUA Test Fixture";
            AccessibleName = "DSH CUA Test Fixture";
            StartPosition = FormStartPosition.Manual;
            Location = new Point(120, 120);
            Size = new Size(940, 720);
            MinimumSize = new Size(640, 480);

            var instructionLabel = new Label
            {
                Name = "InstructionLabel",
                AccessibleName = "Fixture instructions",
                Text = "Dedicated DSH computer-use test fixture. Safe to close. No user data.",
                Location = new Point(20, 15),
                Size = new Size(880, 25)
            };
            Controls.Add(instructionLabel);

            inputTextBox = new TextBox
            {
                Name = "InputTextBox",
                AccessibleName = "Input text",
                Text = "hello world",
                Location = new Point(20, 50),
                Size = new Size(400, 27)
            };
            Controls.Add(inputTextBox);

            actionButton = new Button
            {
                Name = "ActionButton",
                AccessibleName = "Action button",
                Text = "Action button",
                Location = new Point(440, 48),
                Size = new Size(130, 30)
            };
            buttonCountLabel = new Label
            {
                Name = "ButtonCountLabel",
                Text = "Button clicks: 0",
                Location = new Point(590, 50),
                Size = new Size(130, 30)
            };
            Controls.Add(buttonCountLabel);

            actionButton.Click += delegate
            {
                buttonClicks++;
                buttonCountLabel.Text = "Button clicks: " + buttonClicks;
                SetActionStatus("Button clicks: " + buttonClicks);
            };
            Controls.Add(actionButton);

            var resizeButton = new Button
            {
                Name = "ResizeButton",
                AccessibleName = "Resize form",
                Text = "Resize form",
                Location = new Point(590, 95),
                Size = new Size(130, 28)
            };
            resizeButton.Click += delegate
            {
                Size = Size.Width == 940 ? new Size(800, 600) : new Size(940, 720);
                SetActionStatus("Form size: " + Size.Width + "x" + Size.Height);
            };
            Controls.Add(resizeButton);

            toggleCheckBox = new CheckBox
            {
                Name = "ToggleCheckBox",
                AccessibleName = "Toggle checkbox",
                Text = "Toggle checkbox",
                Location = new Point(20, 95),
                Size = new Size(160, 28)
            };
            toggleCheckBox.CheckedChanged += delegate
            {
                SetActionStatus("Checkbox checked: " + toggleCheckBox.Checked);
            };
            Controls.Add(toggleCheckBox);

            choiceComboBox = new ComboBox
            {
                Name = "ChoiceComboBox",
                AccessibleName = "Choice combobox",
                DropDownStyle = ComboBoxStyle.DropDownList,
                Location = new Point(200, 95),
                Size = new Size(180, 28)
            };
            choiceComboBox.Items.AddRange(new object[] { "Alpha", "Beta", "Gamma" });
            choiceComboBox.SelectedIndex = 0;
            choiceComboBox.SelectedIndexChanged += delegate
            {
                SetActionStatus("Combo selection: " + choiceComboBox.SelectedItem);
            };
            Controls.Add(choiceComboBox);

            itemListBox = new ListBox
            {
                Name = "ItemListBox",
                AccessibleName = "Item list",
                Location = new Point(20, 145),
                Size = new Size(360, 180)
            };
            for (var index = 0; index < 40; index++) itemListBox.Items.Add("Item " + index);
            itemListBox.SelectedIndex = 0;
            itemListBox.SelectedIndexChanged += delegate
            {
                SetActionStatus("List selection: " + itemListBox.SelectedIndex);
            };
            Controls.Add(itemListBox);

            pointerPanel = new DoubleBufferedPanel
            {
                Name = "PointerPanel",
                AccessibleName = "Pointer panel",
                Location = new Point(440, 145),
                Size = new Size(450, 360),
                BackColor = Color.White,
                BorderStyle = BorderStyle.FixedSingle,
                TabStop = true
            };
            pointerPanel.MouseDown += OnPointerDown;
            pointerPanel.MouseMove += OnPointerMove;
            pointerPanel.MouseUp += OnPointerUp;
            pointerPanel.MouseClick += OnPointerClick;
            pointerPanel.MouseDoubleClick += OnPointerDoubleClick;
            pointerPanel.MouseWheel += OnPointerWheel;
            pointerPanel.Paint += OnPointerPaint;
            Controls.Add(pointerPanel);

            actionStatusLabel = new Label
            {
                Name = "ActionStatusLabel",
                Text = "Action status: ready",
                Location = new Point(20, 355),
                Size = new Size(390, 55)
            };
            Controls.Add(actionStatusLabel);

            pointerButtonLabel = new Label
            {
                Name = "PointerButtonLabel",
                Text = "Pointer button: ready",
                Location = new Point(440, 515),
                Size = new Size(450, 25)
            };
            Controls.Add(pointerButtonLabel);

            pointerClickLabel = new Label
            {
                Name = "PointerClickLabel",
                Text = "Pointer click: ready",
                Location = new Point(440, 545),
                Size = new Size(450, 25)
            };
            Controls.Add(pointerClickLabel);

            selectionStatusLabel = new Label
            {
                Name = "SelectionStatusLabel",
                Text = "Selection: 0,0,",
                Location = new Point(20, 420),
                Size = new Size(390, 55)
            };
            Controls.Add(selectionStatusLabel);

            keyStatusLabel = new Label
            {
                Name = "KeyStatusLabel",
                Text = "Key status: ready",
                Location = new Point(20, 485),
                Size = new Size(390, 55)
            };
            Controls.Add(keyStatusLabel);

            var actionTreeView = new TreeView
            {
                Name = "ActionTreeView",
                AccessibleName = "Action tree",
                Location = new Point(20, 550),
                Size = new Size(360, 120)
            };
            var rootNode = new TreeNode("Root node") { Name = "RootNode" };
            rootNode.Nodes.Add(new TreeNode("Child node") { Name = "ChildNode" });
            actionTreeView.Nodes.Add(rootNode);
            Controls.Add(actionTreeView);

            inputTextBox.KeyDown += OnKeyDown;
            inputTextBox.KeyUp += OnKeyUp;

            var menuStrip = new MenuStrip { Name = "FixtureMenuStrip", AccessibleName = "Fixture menu" };
            var fileMenu = new ToolStripMenuItem("File") { Name = "FileMenu" };
            var testMenuItem = new ToolStripMenuItem("Test menu item") { Name = "TestMenuItem" };
            testMenuItem.Click += delegate { SetActionStatus("Menu item invoked"); };
            fileMenu.DropDownItems.Add(testMenuItem);
            menuStrip.Items.Add(fileMenu);
            Controls.Add(menuStrip);
            MainMenuStrip = menuStrip;

            selectionTimer = new Timer { Interval = 100 };
            selectionTimer.Tick += delegate
            {
                selectionStatusLabel.Text = "Selection: " + inputTextBox.SelectionStart + ","
                    + inputTextBox.SelectionLength + "," + inputTextBox.SelectedText;
            };
            selectionTimer.Start();
        }

        private void SetActionStatus(string value)
        {
            actionStatusLabel.Text = "Action status: " + value;
        }

        private void OnKeyDown(object sender, KeyEventArgs args)
        {
            keyStatusLabel.Text = "Key status: down " + args.KeyCode + " ctrl=" + args.Control
                + " alt=" + args.Alt + " shift=" + args.Shift;
        }

        private void OnKeyUp(object sender, KeyEventArgs args)
        {
            keyStatusLabel.Text = "Key status: up " + args.KeyCode + " ctrl=" + args.Control
                + " alt=" + args.Alt + " shift=" + args.Shift;
        }

        private void OnPointerDown(object sender, MouseEventArgs args)
        {
            pointerDown = true;
            pointerButton = args.Button;
            pointerStart = args.Location;
            pointerCurrent = args.Location;
            pointerPanel.Focus();
            pointerButtonLabel.Text = "Pointer button: down " + args.Button + " modifiers=" + Control.ModifierKeys;
            SetActionStatus("Pointer down " + args.Button + " modifiers=" + Control.ModifierKeys
                + " at " + args.X + "," + args.Y);
            pointerPanel.Invalidate();
        }

        private void OnPointerMove(object sender, MouseEventArgs args)
        {
            if (!pointerDown) return;
            pointerCurrent = args.Location;
            SetActionStatus("Pointer move " + pointerButton + " at " + args.X + "," + args.Y);
            pointerPanel.Invalidate();
        }

        private void OnPointerUp(object sender, MouseEventArgs args)
        {
            if (!pointerDown) return;
            pointerDown = false;
            pointerCurrent = args.Location;
            pointerButtonLabel.Text = "Pointer button: up " + pointerButton + " modifiers=" + Control.ModifierKeys;
            SetActionStatus("Pointer up " + pointerButton + " modifiers=" + Control.ModifierKeys
                + " from " + pointerStart.X + "," + pointerStart.Y + " to " + args.X + "," + args.Y);
            pointerPanel.Invalidate();
        }

        private void OnPointerClick(object sender, MouseEventArgs args)
        {
            pointerClickEvents++;
            var now = DateTime.Now.Ticks;
            var deltaMs = lastPointerClickTicks == 0 ? 0 : (now - lastPointerClickTicks) / 10000;
            lastPointerClickTicks = now;
            pointerClickLabel.Text = "Pointer click " + args.Button + " modifiers=" + Control.ModifierKeys
                + " count=" + args.Clicks + " events=" + pointerClickEvents + " dt=" + deltaMs
                + " at " + args.X + "," + args.Y;
            SetActionStatus("Pointer click " + args.Button + " modifiers=" + Control.ModifierKeys
                + " count=" + args.Clicks + " at " + args.X + "," + args.Y);
        }

        private void OnPointerDoubleClick(object sender, MouseEventArgs args)
        {
            OnPointerClick(sender, args);
        }

        private void OnPointerWheel(object sender, MouseEventArgs args)
        {
            SetActionStatus("Pointer wheel delta=" + args.Delta + " at " + args.X + "," + args.Y);
        }

        private void OnPointerPaint(object sender, PaintEventArgs args)
        {
            if (!pointerDown && pointerStart == Point.Empty) return;
            using (var pen = new Pen(Color.Blue, 2))
            {
                args.Graphics.DrawLine(pen, pointerStart, pointerCurrent);
            }
        }

        [STAThread]
        private static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new FixtureForm());
        }
    }
}
